import * as assert from 'assert';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { LOG_SCOPES } from '../../constants';
import {
	HarnessDiagnosticsChannel,
	HarnessRegistry,
	HarnessSessionManager,
} from '../../harness';
import { BookmarkStore } from '../../stateStore/bookmarkStore';
import { ConversationStore } from '../../stateStore/conversationStore';
import { MessageStore, type PromptOptionValue } from '../../stateStore/messageStore';
import { WorkspaceStorageService } from '../../stateStore/storage';
import type {
	ExtensionToWebviewMessage,
	HarnessOptionChoiceView,
	HarnessStateSnapshot,
	WebviewToExtensionMessage,
} from '../../ui/sidePanel/components/promptInput/config';
import { ZolariSidePanelProvider } from '../../ui/sidePanel/sidePanelProvider';
import { logger } from '../../utils/logger/logger';
import { redactPayload } from '../../utils/security/secretRedactor';

const TARGET_COMBINATIONS = 3;
const CONNECT_TIMEOUT_MS = 45_000;
const OPTION_TIMEOUT_MS = 20_000;
const TURN_TIMEOUT_MS = 120_000;

/** Pending waiter registered against outbound host-to-webview messages. */
interface MessageWaiter {
	fromIndex: number;
	predicate: (message: ExtensionToWebviewMessage) => boolean;
	resolve: (message: ExtensionToWebviewMessage) => void;
	reject: (error: Error) => void;
	timer: NodeJS.Timeout;
}

/** Recorded summary of a completed end-to-end harness combination run. */
interface CombinationResult {
	harnessId: string;
	modeId?: string;
	modelId?: string;
	effortId?: string;
	responseText: string;
	responsePreview: string;
}

/** Simulated `vscode.WebviewView` bridge capturing outbound IPC and injecting inbound webview messages. */
interface TestWebviewBridge {
	webviewView: vscode.WebviewView;
	received: ExtensionToWebviewMessage[];
	sendToHost: (message: WebviewToExtensionMessage) => void;
	waitForMessage: <T extends ExtensionToWebviewMessage>(
		predicate: (message: ExtensionToWebviewMessage) => message is T,
		timeoutMs: number,
		fromIndex?: number,
		label?: string
	) => Promise<T>;
	dispose: () => void;
}

/** Dedicated file logger recording structured integration test run details under `test-logs/`. */
interface IntegrationTestLogger {
	filePath: string;
	log: (level: 'INFO' | 'WARN' | 'ERROR', message: string, data?: unknown) => void;
	flush: () => Promise<void>;
}

/** Formats local time as `YYYYMMDD-HHmmss` for integration test log filenames. */
function formatLogTimestamp(date: Date = new Date()): string {
	const pad = (n: number): string => String(n).padStart(2, '0');
	return (
		`${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-` +
		`${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
	);
}

/** Formats local wall-clock time as `HH:MM:SS` for individual log lines. */
function formatLineTime(date: Date = new Date()): string {
	const pad = (n: number): string => String(n).padStart(2, '0');
	return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Creates a timestamped `.log` file under `<repoRoot>/test-logs/` with serialized async writes. */
async function createIntegrationLogFile(repoRoot: string): Promise<IntegrationTestLogger> {
	const logDir = path.join(repoRoot, 'test-logs');
	await fs.mkdir(logDir, { recursive: true });
	const filePath = path.join(logDir, `integration-test-${formatLogTimestamp()}.log`);
	let writeChain: Promise<void> = fs.writeFile(
		filePath,
		`=== Zolari PromptInput Harness Integration Test Run (${new Date().toISOString()}) ===\n`,
		'utf8'
	);

	const log = (level: 'INFO' | 'WARN' | 'ERROR', message: string, data?: unknown): void => {
		let entry = `[${formatLineTime()}] [${level}] ${message}\n`;
		if (data !== undefined) {
			try {
				entry += `${JSON.stringify(redactPayload(data), null, 2)}\n`;
			} catch {
				entry += `${String(data)}\n`;
			}
		}
		writeChain = writeChain.then(() => fs.appendFile(filePath, entry, 'utf8'));
	};

	return {
		filePath,
		log,
		flush: async () => {
			await writeChain;
		},
	};
}

/** Creates an in-memory `vscode.Memento` double for isolated integration tests. */
function createMemoryMemento(): vscode.Memento {
	const store = new Map<string, unknown>();
	return {
		keys: () => [...store.keys()],
		get<T>(key: string, defaultValue?: T): T | undefined {
			return store.has(key) ? (store.get(key) as T) : defaultValue;
		},
		async update(key: string, value: unknown): Promise<void> {
			if (value === undefined) {
				store.delete(key);
			} else {
				store.set(key, value);
			}
		},
	};
}

/** Creates a minimal isolated `vscode.ExtensionContext` backed by a temporary storage directory. */
function createTestExtensionContext(tempDir: string): vscode.ExtensionContext {
	const storageUri = vscode.Uri.file(path.join(tempDir, 'workspace-storage'));
	const globalStorageUri = vscode.Uri.file(path.join(tempDir, 'global-storage'));
	const extensionUri = vscode.Uri.file(path.resolve(__dirname, '..', '..', '..'));
	const subscriptions: vscode.Disposable[] = [];
	const workspaceState = createMemoryMemento();
	const globalState = Object.assign(createMemoryMemento(), {
		setKeysForSync: (_keys: readonly string[]) => undefined,
	});

	return {
		subscriptions,
		workspaceState,
		globalState,
		extensionUri,
		extensionPath: extensionUri.fsPath,
		storageUri,
		globalStorageUri,
		logUri: vscode.Uri.file(path.join(tempDir, 'logs')),
		extensionMode: vscode.ExtensionMode.Test,
	} as unknown as vscode.ExtensionContext;
}

/** Builds a mock `vscode.WebviewView` wired to record outbound messages and dispatch inbound IPC. */
function createWebviewBridge(): TestWebviewBridge {
	const received: ExtensionToWebviewMessage[] = [];
	const waiters = new Set<MessageWaiter>();
	const receiveEmitter = new vscode.EventEmitter<WebviewToExtensionMessage>();
	const disposeEmitter = new vscode.EventEmitter<void>();
	const visibilityEmitter = new vscode.EventEmitter<void>();

	const notifyWaiters = (): void => {
		for (const waiter of [...waiters]) {
			for (let idx = waiter.fromIndex; idx < received.length; idx += 1) {
				const candidate = received[idx];
				if (waiter.predicate(candidate)) {
					clearTimeout(waiter.timer);
					waiters.delete(waiter);
					waiter.resolve(candidate);
					break;
				}
			}
		}
	};

	const webview = {
		options: {} as vscode.WebviewOptions,
		html: '',
		cspSource: 'https://test-csp-source',
		asWebviewUri: (uri: vscode.Uri) => uri,
		onDidReceiveMessage: receiveEmitter.event,
		postMessage: async (message: ExtensionToWebviewMessage): Promise<boolean> => {
			received.push(message);
			notifyWaiters();
			return true;
		},
	} as unknown as vscode.Webview;

	const webviewView = {
		viewType: 'Zolari.sidePanelView',
		webview,
		visible: true,
		onDidDispose: disposeEmitter.event,
		onDidChangeVisibility: visibilityEmitter.event,
		show: () => undefined,
	} as unknown as vscode.WebviewView;

	const waitForMessage = <T extends ExtensionToWebviewMessage>(
		predicate: (message: ExtensionToWebviewMessage) => message is T,
		timeoutMs: number,
		fromIndex = 0,
		label = 'expected webview message'
	): Promise<T> => {
		for (let idx = fromIndex; idx < received.length; idx += 1) {
			const candidate = received[idx];
			if (predicate(candidate)) {
				return Promise.resolve(candidate);
			}
		}

		return new Promise<T>((resolve, reject) => {
			const timer = setTimeout(() => {
				waiters.delete(waiter);
				const recentTypes = received
					.slice(Math.max(0, received.length - 8))
					.map((msg) => msg.type)
					.join(', ');
				reject(
					new Error(
						`Timed out after ${timeoutMs}ms waiting for ${label}. Recent messages: [${recentTypes}]`
					)
				);
			}, timeoutMs);

			const waiter: MessageWaiter = {
				fromIndex,
				predicate,
				resolve: (msg) => resolve(msg as T),
				reject,
				timer,
			};
			waiters.add(waiter);
		});
	};

	return {
		webviewView,
		received,
		sendToHost: (message: WebviewToExtensionMessage) => {
			receiveEmitter.fire(message);
		},
		waitForMessage,
		dispose: () => {
			for (const waiter of waiters) {
				clearTimeout(waiter.timer);
				waiter.reject(new Error('Webview bridge disposed while waiting for message.'));
			}
			waiters.clear();
			disposeEmitter.fire();
			receiveEmitter.dispose();
			disposeEmitter.dispose();
			visibilityEmitter.dispose();
		},
	};
}

/** Type guard matching `syncHarnessState` outbound messages. */
function isSyncHarnessState(
	message: ExtensionToWebviewMessage
): message is Extract<ExtensionToWebviewMessage, { type: 'syncHarnessState' }> {
	return message.type === 'syncHarnessState';
}

/** Selects an option choice from available entries, preferring an unused or distinct option for variety. */
function pickOptionChoice(
	choices: readonly HarnessOptionChoiceView[],
	currentId: string | undefined,
	comboIndex: number,
	usedIds?: Set<string>,
	preferIds?: readonly string[]
): HarnessOptionChoiceView | undefined {
	if (choices.length === 0) {
		return undefined;
	}
	if (preferIds && preferIds.length > 0) {
		for (const preferred of preferIds) {
			const match = choices.find(
				(choice) => choice.id.toLowerCase() === preferred.toLowerCase()
			);
			if (match && (!usedIds || !usedIds.has(match.id))) {
				return match;
			}
		}
	}
	if (usedIds) {
		const unused = choices.find((choice) => !usedIds.has(choice.id));
		if (unused) {
			return unused;
		}
	}
	if (choices.length > 1 && currentId) {
		const rotated = choices[comboIndex % choices.length];
		if (rotated.id !== currentId) {
			return rotated;
		}
		const distinct = choices.find((choice) => choice.id !== currentId);
		if (distinct) {
			return distinct;
		}
	}
	return choices[comboIndex % choices.length];
}

suite('PromptInput Harness Integration', function () {
	this.timeout(360_000);

	let tempDir: string;
	let harnessDiagnostics: HarnessDiagnosticsChannel;
	let workspaceStorageService: WorkspaceStorageService;
	let conversationStore: ConversationStore;
	let bookmarkStore: BookmarkStore;
	let messageStore: MessageStore;
	let harnessRegistry: HarnessRegistry;
	let harnessSessionManager: HarnessSessionManager;
	let sidePanelProvider: ZolariSidePanelProvider;
	let bridge: TestWebviewBridge;
	let testLogger: IntegrationTestLogger;

	setup(async () => {
		const repoRoot = path.resolve(__dirname, '..', '..', '..');
		testLogger = await createIntegrationLogFile(repoRoot);
		process.stdout.write(`[IntegrationTest] Log file: ${testLogger.filePath}\n`);

		tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zolari-prompt-int-'));
		const context = createTestExtensionContext(tempDir);

		harnessDiagnostics = new HarnessDiagnosticsChannel();
		workspaceStorageService = new WorkspaceStorageService(context);
		conversationStore = new ConversationStore(context, workspaceStorageService);
		bookmarkStore = new BookmarkStore(context);
		messageStore = new MessageStore();
		harnessRegistry = new HarnessRegistry(context, harnessDiagnostics);
		harnessSessionManager = new HarnessSessionManager(
			harnessRegistry,
			conversationStore,
			harnessDiagnostics
		);

		sidePanelProvider = new ZolariSidePanelProvider(
			context.extensionUri,
			messageStore,
			undefined,
			undefined,
			undefined,
			bookmarkStore,
			undefined,
			undefined,
			{
				conversationStore,
				harnessRegistry,
				harnessSessionManager,
				workspaceStorageService,
				storageUri: context.storageUri,
				registerDiffProvider: false,
			}
		);

		await workspaceStorageService.initialize();
		await conversationStore.initialize();
		await harnessRegistry.discoverAll();

		bridge = createWebviewBridge();
		sidePanelProvider.resolveWebviewView(
			bridge.webviewView,
			{} as vscode.WebviewViewResolveContext,
			new vscode.CancellationTokenSource().token
		);
	});

	teardown(async () => {
		if (testLogger) {
			testLogger.log('INFO', 'Integration test teardown complete');
			await testLogger.flush();
		}
		bridge?.dispose();
		sidePanelProvider?.dispose();
		if (harnessSessionManager) {
			await harnessSessionManager.dispose();
		}
		conversationStore?.dispose();
		workspaceStorageService?.dispose();
		harnessDiagnostics?.dispose();
		if (tempDir) {
			await fs.rm(tempDir, { recursive: true, force: true });
		}
	});

	test('selects harness, mode, model, effort and receives Hi response across 3 available harness combinations', async () => {
		// Step 0: Handshake (`ready`) and read discovered harnesses from `syncHarnessState`.
		const readyIdx = bridge.received.length;
		bridge.sendToHost({ type: 'ready' });
		const initialSnapshot = await bridge.waitForMessage(
			isSyncHarnessState,
			15_000,
			readyIdx,
			'initial syncHarnessState'
		);
		await bridge.waitForMessage(
			(msg): msg is Extract<ExtensionToWebviewMessage, { type: 'syncMessages' }> =>
				msg.type === 'syncMessages',
			15_000,
			readyIdx,
			'initial syncMessages'
		);

		const availableHarnesses = initialSnapshot.availableHarnesses.filter(
			(harness) => harness.status === 'available'
		);
		testLogger.log('INFO', 'Harness discovery snapshot received', {
			available: availableHarnesses.map((h) => ({
				id: h.id,
				displayName: h.displayName,
				version: h.version,
			})),
			unavailable: initialSnapshot.availableHarnesses
				.filter((h) => h.status !== 'available')
				.map((h) => ({ id: h.id, status: h.status })),
		});
		assert.ok(
			availableHarnesses.length > 0,
			'Expected at least one available agent harness installed on this machine.'
		);

		const completedCombinations: CombinationResult[] = [];
		const readyHarnessIds: string[] = [];
		const skippedHarnesses: Array<{ harnessId: string; reason: string }> = [];
		const usedModelsByHarness = new Map<string, Set<string>>();

		const runCombination = async (
			harnessId: string,
			comboIndex: number
		): Promise<{ ready: boolean; error?: string }> => {
			// Step 1a: Select agent harness.
			const selectIdx = bridge.received.length;
			bridge.sendToHost({ type: 'selectHarness', harnessId });
			let snapshot: HarnessStateSnapshot = await bridge.waitForMessage(
				(msg): msg is Extract<ExtensionToWebviewMessage, { type: 'syncHarnessState' }> =>
					msg.type === 'syncHarnessState' &&
					msg.activeHarnessId === harnessId &&
					msg.connectionState !== 'connecting',
				CONNECT_TIMEOUT_MS,
				selectIdx,
				`selectHarness(${harnessId}) ready state`
			);

			if (snapshot.connectionState !== 'ready') {
				testLogger.log('WARN', `Step 1a: Harness '${harnessId}' not ready`, {
					connectionState: snapshot.connectionState,
					errorMessage: snapshot.errorMessage,
				});
				return {
					ready: false,
					error: snapshot.errorMessage ?? snapshot.connectionState,
				};
			}

			testLogger.log('INFO', `Step 1a: Selected agent harness '${harnessId}'`, {
				combination: comboIndex + 1,
				connectionState: snapshot.connectionState,
				availableModes: snapshot.modes.map((m) => m.id),
				availableModels: snapshot.models.map((m) => m.id),
				availableEffortLevels: snapshot.effortLevels.map((e) => e.id),
			});

			// Step 1b: Select execution mode from available modes.
			let chosenModeId: string | undefined;
			const chosenMode = pickOptionChoice(snapshot.modes, snapshot.currentModeId, comboIndex);
			if (chosenMode) {
				const modeIdx = bridge.received.length;
				bridge.sendToHost({
					type: 'setHarnessOption',
					key: 'mode',
					value: chosenMode.id,
				});
				snapshot = await bridge.waitForMessage(
					(msg): msg is Extract<ExtensionToWebviewMessage, { type: 'syncHarnessState' }> =>
						msg.type === 'syncHarnessState' &&
						(msg.currentModeId === chosenMode.id || Boolean(msg.errorMessage)),
					OPTION_TIMEOUT_MS,
					modeIdx,
					`setHarnessOption(mode=${chosenMode.id}) on ${harnessId}`
				);
				assert.strictEqual(
					snapshot.errorMessage,
					undefined,
					`Setting mode '${chosenMode.id}' on '${harnessId}' failed: ${snapshot.errorMessage}`
				);
				assert.strictEqual(
					snapshot.currentModeId,
					chosenMode.id,
					`Expected currentModeId to equal '${chosenMode.id}' on '${harnessId}'.`
				);
				chosenModeId = chosenMode.id;
				testLogger.log('INFO', `Step 1b: Selected execution mode '${chosenMode.id}'`, {
					harnessId,
					modeId: chosenMode.id,
					label: chosenMode.label,
				});
			} else {
				testLogger.log('INFO', `Step 1b: No execution modes advertised for '${harnessId}'`);
			}

			// Step 1c: Select model from available models.
			let chosenModelId: string | undefined;
			const usedModels = usedModelsByHarness.get(harnessId) ?? new Set<string>();
			usedModelsByHarness.set(harnessId, usedModels);
			const chosenModel = pickOptionChoice(
				snapshot.models,
				snapshot.currentModelId,
				comboIndex,
				usedModels
			);
			if (chosenModel) {
				const modelIdx = bridge.received.length;
				bridge.sendToHost({
					type: 'setHarnessOption',
					key: 'model',
					value: chosenModel.id,
				});
				snapshot = await bridge.waitForMessage(
					(msg): msg is Extract<ExtensionToWebviewMessage, { type: 'syncHarnessState' }> =>
						msg.type === 'syncHarnessState' &&
						(msg.currentModelId === chosenModel.id || Boolean(msg.errorMessage)),
					OPTION_TIMEOUT_MS,
					modelIdx,
					`setHarnessOption(model=${chosenModel.id}) on ${harnessId}`
				);
				assert.strictEqual(
					snapshot.errorMessage,
					undefined,
					`Setting model '${chosenModel.id}' on '${harnessId}' failed: ${snapshot.errorMessage}`
				);
				assert.strictEqual(
					snapshot.currentModelId,
					chosenModel.id,
					`Expected currentModelId to equal '${chosenModel.id}' on '${harnessId}'.`
				);
				chosenModelId = chosenModel.id;
				usedModels.add(chosenModel.id);
				testLogger.log('INFO', `Step 1c: Selected model '${chosenModel.id}'`, {
					harnessId,
					modelId: chosenModel.id,
					label: chosenModel.label,
				});
			} else {
				testLogger.log('INFO', `Step 1c: No models advertised for '${harnessId}'`);
			}

			// Step 1d: Select reasoning effort from available effort levels (when advertised).
			let chosenEffortId: string | undefined;
			const chosenEffort = pickOptionChoice(
				snapshot.effortLevels,
				snapshot.currentEffortId,
				comboIndex,
				undefined,
				['low', 'minimal', 'medium']
			);
			if (chosenEffort) {
				const effortIdx = bridge.received.length;
				bridge.sendToHost({
					type: 'setHarnessOption',
					key: 'effort',
					value: chosenEffort.id,
				});
				snapshot = await bridge.waitForMessage(
					(msg): msg is Extract<ExtensionToWebviewMessage, { type: 'syncHarnessState' }> =>
						msg.type === 'syncHarnessState' &&
						(msg.currentEffortId === chosenEffort.id || Boolean(msg.errorMessage)),
					OPTION_TIMEOUT_MS,
					effortIdx,
					`setHarnessOption(effort=${chosenEffort.id}) on ${harnessId}`
				);
				assert.strictEqual(
					snapshot.errorMessage,
					undefined,
					`Setting effort '${chosenEffort.id}' on '${harnessId}' failed: ${snapshot.errorMessage}`
				);
				assert.strictEqual(
					snapshot.currentEffortId,
					chosenEffort.id,
					`Expected currentEffortId to equal '${chosenEffort.id}' on '${harnessId}'.`
				);
				chosenEffortId = chosenEffort.id;
				testLogger.log('INFO', `Step 1d: Selected reasoning effort '${chosenEffort.id}'`, {
					harnessId,
					effortId: chosenEffort.id,
					label: chosenEffort.label,
				});
			} else {
				testLogger.log(
					'INFO',
					`Step 1d: No reasoning effort levels advertised for '${harnessId}'`
				);
			}

			// Step 1e: Send "Hi" message and verify the model responds.
			const selectedOptions: Record<string, PromptOptionValue> = {
				agent: harnessId,
				...(chosenModeId ? { default: chosenModeId } : {}),
				...(chosenModelId ? { efficiency: chosenModelId } : {}),
				...(chosenEffortId ? { effort: chosenEffortId } : {}),
			};
			const turnStartedAt = Date.now();
			const sendIdx = bridge.received.length;
			testLogger.log('INFO', `Step 1e: Sending prompt 'Hi' to '${harnessId}'`, {
				combination: comboIndex + 1,
				harnessId,
				modeId: chosenModeId ?? null,
				modelId: chosenModelId ?? null,
				effortId: chosenEffortId ?? null,
				prompt: 'Hi',
			});
			bridge.sendToHost({
				type: 'sendMessage',
				text: 'Hi',
				selectedOptions,
			});

			await bridge.waitForMessage(
				(msg): msg is Extract<ExtensionToWebviewMessage, { type: 'messageAdded' }> =>
					msg.type === 'messageAdded' &&
					msg.message.role === 'user' &&
					msg.message.text === 'Hi',
				10_000,
				sendIdx,
				`user messageAdded('Hi') on ${harnessId}`
			);

			const turnStartOrError = await bridge.waitForMessage(
				(
					msg
				): msg is Extract<
					ExtensionToWebviewMessage,
					{ type: 'turnStarted' } | { type: 'messageAdded' }
				> =>
					(msg.type === 'turnStarted' && msg.harnessId === harnessId) ||
					(msg.type === 'messageAdded' &&
						msg.message.role === 'assistant' &&
						msg.message.status === 'error'),
				CONNECT_TIMEOUT_MS,
				sendIdx,
				`turnStarted on ${harnessId}`
			);

			assert.strictEqual(
				turnStartOrError.type,
				'turnStarted',
				`Prompt dispatch failed on '${harnessId}': ${turnStartOrError.type === 'messageAdded'
					? (turnStartOrError.message.errorMessage ?? turnStartOrError.message.text)
					: 'unknown error'
				}`
			);

			const turnCompleted = await bridge.waitForMessage(
				(msg): msg is Extract<ExtensionToWebviewMessage, { type: 'turnCompleted' }> =>
					msg.type === 'turnCompleted' && msg.turnId === turnStartOrError.turnId,
				TURN_TIMEOUT_MS,
				sendIdx,
				`turnCompleted on ${harnessId}`
			);

			assert.strictEqual(
				turnCompleted.status,
				'completed',
				`Turn did not complete cleanly on '${harnessId}' (status=${turnCompleted.status}): ${turnCompleted.errorMessage ?? 'no error message'
				}`
			);

			const textDeltas = bridge.received
				.slice(sendIdx)
				.filter(
					(msg): msg is Extract<ExtensionToWebviewMessage, { type: 'assistantTextDelta' }> =>
						msg.type === 'assistantTextDelta' &&
						msg.messageId === turnStartOrError.messageId
				)
				.map((msg) => msg.delta);
			const streamedText = textDeltas.join('');

			const thoughtDeltas = bridge.received
				.slice(sendIdx)
				.filter(
					(
						msg
					): msg is Extract<ExtensionToWebviewMessage, { type: 'assistantThoughtDelta' }> =>
						msg.type === 'assistantThoughtDelta' &&
						msg.messageId === turnStartOrError.messageId
				)
				.map((msg) => msg.delta);
			const streamedThoughts = thoughtDeltas.join('');

			const finalText = (turnCompleted.finalMessage?.text ?? streamedText).trim();
			const thoughts = (turnCompleted.finalMessage?.thoughts ?? streamedThoughts).trim();
			const usage = turnCompleted.finalMessage?.usage;
			assert.ok(
				finalText.length > 0,
				`Expected non-empty model response for 'Hi' on '${harnessId}'.`
			);

			const storedAssistant = sidePanelProvider
				.getMessageStore()
				.getMessageById(turnStartOrError.messageId);
			assert.ok(
				storedAssistant,
				`Expected stored assistant message '${turnStartOrError.messageId}' in MessageStore.`
			);
			assert.strictEqual(storedAssistant.role, 'assistant');
			assert.strictEqual(storedAssistant.status, 'completed');
			assert.ok(
				storedAssistant.text.trim().length > 0,
				`Expected stored assistant message text to be non-empty on '${harnessId}'.`
			);

			const preview = finalText.replace(/\s+/g, ' ').slice(0, 120);
			const durationMs = Date.now() - turnStartedAt;
			completedCombinations.push({
				harnessId,
				modeId: chosenModeId,
				modelId: chosenModelId,
				effortId: chosenEffortId,
				responseText: finalText,
				responsePreview: preview,
			});

			testLogger.log('INFO', `Step 1e: Received 'Hi' response from '${harnessId}'`, {
				combination: completedCombinations.length,
				harnessId,
				modeId: chosenModeId ?? null,
				modelId: chosenModelId ?? null,
				effortId: chosenEffortId ?? null,
				prompt: 'Hi',
				turnId: turnStartOrError.turnId,
				durationMs,
				status: turnCompleted.status,
				streamedChunkCount: textDeltas.length,
				responseText: finalText,
				thoughts: thoughts || null,
				usage: usage ?? null,
			});
			process.stdout.write(
				`[IntegrationTest] Combo ${completedCombinations.length}/${TARGET_COMBINATIONS}: ` +
				`harness=${harnessId} mode=${chosenModeId ?? 'n/a'} model=${chosenModelId ?? 'n/a'} ` +
				`effort=${chosenEffortId ?? 'n/a'} (${durationMs}ms)\n` +
				`[IntegrationTest]   AI Response: ${finalText}\n`
			);

			logger.info(LOG_SCOPES.SIDE_PANEL, 'Integration combination completed', () => ({
				combination: completedCombinations.length,
				harnessId,
				modeId: chosenModeId,
				modelId: chosenModelId,
				effortId: chosenEffortId,
				responsePreview: preview,
			}));

			return { ready: true };
		};

		// Pass 1: Try distinct available harnesses on this machine up to TARGET_COMBINATIONS.
		for (const harness of availableHarnesses) {
			if (completedCombinations.length >= TARGET_COMBINATIONS) {
				break;
			}
			const outcome = await runCombination(harness.id, completedCombinations.length);
			if (outcome.ready) {
				readyHarnessIds.push(harness.id);
			} else {
				skippedHarnesses.push({
					harnessId: harness.id,
					reason: outcome.error ?? 'not ready',
				});
			}
		}

		// Pass 2: If fewer than 3 distinct harnesses were ready, backfill remaining combinations
		// across the ready harnesses with alternative mode/model/effort selections.
		let backfillCursor = 0;
		while (
			completedCombinations.length < TARGET_COMBINATIONS &&
			readyHarnessIds.length > 0
		) {
			const harnessId = readyHarnessIds[backfillCursor % readyHarnessIds.length];
			backfillCursor += 1;
			const outcome = await runCombination(harnessId, completedCombinations.length);
			assert.strictEqual(
				outcome.ready,
				true,
				`Expected previously ready harness '${harnessId}' to reconnect cleanly: ${outcome.error}`
			);
		}

		testLogger.log('INFO', 'Integration test run summary', {
			completedCount: completedCombinations.length,
			targetCount: TARGET_COMBINATIONS,
			combinations: completedCombinations,
			skippedHarnesses,
		});

		assert.strictEqual(
			completedCombinations.length,
			TARGET_COMBINATIONS,
			`Expected ${TARGET_COMBINATIONS} completed harness combinations, got ${completedCombinations.length}. ` +
			`Skipped harnesses: ${JSON.stringify(skippedHarnesses)}`
		);
	});
});
