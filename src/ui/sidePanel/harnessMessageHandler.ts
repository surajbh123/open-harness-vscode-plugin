import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import { LOG_SCOPES, WORKSPACE_STORAGE } from '../../constants';
import {
	createDefaultHarnessCapabilities,
	type ActiveSessionSnapshot,
	type ApprovalResolution,
	type HarnessAuthMethod,
	type HarnessCapabilities,
	type HarnessId,
	type HarnessRegistry,
	type HarnessSessionManager,
	type NormalizedHarnessEvent,
	type NormalizedTurnInput,
	type UserQuestionResolution,
} from '../../harness';
import type { ContextReference } from '../../stateStore/context';
import type { ConversationStore } from '../../stateStore/conversationStore';
import {
	cloneChatMessage,
	type ChatMessage,
	type MessageStore,
	type ToolCallDiff,
} from '../../stateStore/messageStore';
import type { WorkspaceStorageService } from '../../stateStore/storage';
import { logger } from '../../utils/logger/logger';
import type {
	AgentQuestionViewModel,
	ExtensionToWebviewMessage,
	HarnessAuthMethodView,
	HarnessCapabilitiesView,
	HarnessConnectionState,
	HarnessItemConnectionStatus,
	HarnessStateSnapshot,
	HarnessSummaryView,
	ToolApprovalViewModel,
	ToolCallViewModel,
	WebviewToExtensionMessage,
} from './components/promptInput/config';
import {
	extractRawToolLocationsSync,
	ToolLocationVerifier,
	type VerifiedToolLocation,
} from './toolLocations';

const ZOLARI_DIFF_SCHEME = 'zolari-diff';
const MAX_TOOL_PREVIEW_CHARS = 4000;
const ANSI_ESCAPE_RE =
	/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b[@-Z\\-_]/g;

/** Formats a bounded, ANSI-stripped string preview for tool call inputs and outputs. */
function formatToolPayloadPreview(payload: unknown): string | undefined {
	if (payload === undefined || payload === null) {
		return undefined;
	}
	let raw: string;
	if (typeof payload === 'string') {
		raw = payload;
	} else {
		try {
			raw = JSON.stringify(payload, null, 2);
		} catch {
			raw = String(payload);
		}
	}
	const cleaned = raw.replace(ANSI_ESCAPE_RE, '').trim();
	if (!cleaned) {
		return undefined;
	}
	return cleaned.length > MAX_TOOL_PREVIEW_CHARS
		? `${cleaned.slice(0, MAX_TOOL_PREVIEW_CHARS)}\n… [truncated]`
		: cleaned;
}

/** Host dependencies required by {@link HarnessMessageHandler}. */
export interface HarnessMessageHandlerDeps {
	conversationStore: ConversationStore;
	messageStore: MessageStore;
	harnessRegistry: HarnessRegistry;
	harnessSessionManager: HarnessSessionManager;
	workspaceStorageService?: WorkspaceStorageService;
	getWebview?: () => vscode.Webview | undefined;
	postToWebview: (message: ExtensionToWebviewMessage) => void;
	/**
	 * Whether to register the `zolari-diff` virtual `TextDocumentContentProvider`.
	 * Defaults to `true`; pass `false` in secondary or test instances to avoid colliding
	 * with the active extension's provider registration.
	 */
	registerDiffProvider?: boolean;
}

/** Projects full backend capabilities onto the serializable webview capability subset. */
function toWebviewCapabilities(capabilities?: HarnessCapabilities): HarnessCapabilitiesView {
	const caps = capabilities ?? createDefaultHarnessCapabilities();
	return {
		midTurnCancel: caps.midTurnCancel,
		midTurnSteer: caps.midTurnSteer,
		dynamicModels: caps.dynamicModels,
		dynamicModes: caps.dynamicModes,
		dynamicEffortLevels: caps.dynamicEffortLevels,
		remoteExecution: caps.remoteExecution,
		imageInput: caps.imageInput,
		audioInput: caps.audioInput,
		contextWindowUsage: caps.contextWindowUsage,
	};
}

/** Detects whether an adapter or transport error indicates that CLI login is required. */
function isAuthErrorMessage(message: string): boolean {
	return /\b(auth|login|sign\s*in|unauthenticated|unauthorized|401|not\s+logged\s+in|credentials?)\b/i.test(
		message
	);
}

/**
 * Bridges the Zolari side-panel webview with {@link HarnessSessionManager},
 * {@link HarnessRegistry}, and {@link ConversationStore}. Handles harness
 * selection, dynamic mode/model/effort changes, streaming prompt turns,
 * mid-turn cancellation, 1-click CLI login, and full panel re-hydration on `ready`.
 */
export class HarnessMessageHandler implements vscode.Disposable {
	private readonly deps: HarnessMessageHandlerDeps;
	private readonly eventSubscription: vscode.Disposable;
	private readonly diffProviderDisposable: vscode.Disposable | undefined;
	private readonly diffVirtualContents = new Map<string, string>();
	private readonly diffsByToolCallId = new Map<string, ToolCallDiff>();
	private readonly toolCallsById = new Map<string, ToolCallViewModel>();
	private readonly locationVerifier = new ToolLocationVerifier();
	private readonly pendingApprovals = new Map<
		string,
		{ messageId: string; request: ToolApprovalViewModel }
	>();
	private readonly pendingQuestions = new Map<
		string,
		{ messageId: string; request: AgentQuestionViewModel }
	>();

	private activeConversationId: string | undefined;
	private selectedHarnessId: HarnessId | undefined;
	private connectionState: HarnessConnectionState = 'disconnected';
	private authMethods: HarnessAuthMethod[] | undefined;
	private lastErrorMessage: string | undefined;
	private lastContextWindow: { used: number; size: number } | undefined;
	private activeTurn: { messageId: string; turnId: string; harnessId: HarnessId } | undefined;
	private readonly turnToMessageId = new Map<string, string>();
	private readonly harnessConnectionStatuses = new Map<
		HarnessId,
		{ status: HarnessItemConnectionStatus; error?: string }
	>();
	private isRefreshingHarnesses = false;
	private hydrationPromise?: Promise<void>;
	private readonly checkpointTimers = new Map<
		string,
		{ timer: NodeJS.Timeout; mode: 'checkpoint' | 'enrichment' }
	>();
	private lastCompletedTurnMessageId: string | undefined;

	/** Creates a harness bridge handler and subscribes to session manager events. */
	public constructor(deps: HarnessMessageHandlerDeps) {
		this.deps = deps;
		this.attachPersistenceHooks();
		this.eventSubscription = this.deps.harnessSessionManager.onEvent((event) => {
			this.handleHarnessEvent(event);
		});
		if (deps.registerDiffProvider !== false) {
			this.diffProviderDisposable = vscode.workspace.registerTextDocumentContentProvider(
				ZOLARI_DIFF_SCHEME,
				{
					provideTextDocumentContent: (uri: vscode.Uri): string =>
						this.diffVirtualContents.get(uri.toString()) ?? '',
				}
			);
		}
	}

	/** Synchronously cancels pending checkpoint/enrichment timers and queues their latest snapshots for flush. */
	public flushPendingCheckpointsSync(): void {
		for (const [messageId, entry] of [...this.checkpointTimers.entries()]) {
			clearTimeout(entry.timer);
			this.checkpointTimers.delete(messageId);
			const snapshot = this.deps.messageStore.getMessageById(messageId);
			if (!snapshot) {
				continue;
			}
			const cloned = cloneChatMessage(snapshot);
			if (entry.mode === 'checkpoint') {
				void this.checkpointMessageAsync(cloned);
			} else {
				void this.persistMessageAsync(cloned);
			}
		}
	}

	/** Disposes the session manager event subscription, timers, and virtual diff provider. */
	public dispose(): void {
		this.flushPendingCheckpointsSync();
		this.deps.messageStore.setMutationHooks(undefined);
		this.eventSubscription.dispose();
		this.diffProviderDisposable?.dispose();
		this.diffVirtualContents.clear();
		this.diffsByToolCallId.clear();
		this.toolCallsById.clear();
		this.locationVerifier.clear();
		this.pendingApprovals.clear();
		this.pendingQuestions.clear();
	}

	/** Pushes refreshed harness discovery results and persisted messages once startup init finishes. */
	public notifyDiscoveryReady(): void {
		void this.hydrateConversationIfNeeded().then(() => {
			this.postHarnessStateSync();
		});
	}

	/**
	 * Re-hydrates the webview on `ready` in canonical order:
	 * 1. Flush active delta buffer so `MessageStore` has all live tokens
	 * 2. Post `syncHarnessState` (so friendly harness names are known before rendering)
	 * 3. Post `syncMessages` (with strict attachment webview URIs)
	 * 4. Replay unresolved tool approvals and agent questions
	 */
	public async syncToWebview(): Promise<void> {
		await this.hydrateConversationIfNeeded();
		if (this.activeConversationId) {
			this.deps.harnessSessionManager.flushActiveDeltaBuffer(this.activeConversationId);
		}
		this.postHarnessStateSync();
		const preparedMessages = await this.prepareMessagesForWebview(
			this.deps.messageStore.getMessages()
		);
		this.deps.postToWebview({
			type: 'syncMessages',
			messages: preparedMessages,
		});
		for (const pending of this.pendingApprovals.values()) {
			this.deps.postToWebview({
				type: 'toolApprovalRequested',
				messageId: pending.messageId,
				request: pending.request,
			});
		}
		for (const pending of this.pendingQuestions.values()) {
			this.deps.postToWebview({
				type: 'agentQuestionRequested',
				messageId: pending.messageId,
				request: pending.request,
			});
		}
	}

	/**
	 * Routes harness-specific webview messages (`selectHarness`, `testHarnessConnection`,
	 * `refreshHarnesses`, `setHarnessOption`, `cancelActiveTurn`, `triggerHarnessLogin`).
	 * Returns `true` when handled.
	 */
	public handleWebviewMessage(message: WebviewToExtensionMessage): boolean {
		switch (message.type) {
			case 'selectHarness': {
				void this.handleSelectHarness(message.harnessId as HarnessId);
				return true;
			}
			case 'testHarnessConnection': {
				void this.handleTestHarnessConnection(message.harnessId as HarnessId);
				return true;
			}
			case 'refreshHarnesses': {
				void this.handleRefreshHarnesses();
				return true;
			}
			case 'setHarnessOption': {
				void this.handleSetHarnessOption(message.key, message.value);
				return true;
			}
			case 'cancelActiveTurn': {
				void this.handleCancelActiveTurn();
				return true;
			}
			case 'triggerHarnessLogin': {
				void this.handleTriggerHarnessLogin(
					message.harnessId as HarnessId,
					message.authMethodId
				);
				return true;
			}
			case 'resolveToolApproval': {
				void this.handleResolveToolApproval(message);
				return true;
			}
			case 'resolveAgentQuestion': {
				void this.handleResolveAgentQuestion(message);
				return true;
			}
			case 'openDiffPreview': {
				void this.handleOpenDiffPreview(message.toolCallId);
				return true;
			}
			case 'runArenaCompare': {
				void this.handleRunArenaCompare(
					message.leftHarnessId as HarnessId,
					message.rightHarnessId as HarnessId,
					message.text
				);
				return true;
			}
			case 'downloadHarnessResponse': {
				void this.handleDownloadHarnessResponse(message);
				return true;
			}
			case 'openHarnessResponseInEditor': {
				void this.handleOpenHarnessResponseInEditor(message);
				return true;
			}
			default:
				return false;
		}
	}

	/**
	 * Persists a newly submitted user prompt into the active conversation thread
	 * and dispatches it to the active agent harness for live streaming.
	 */
	public async handlePromptSubmission(storedMessage: ChatMessage): Promise<void> {
		const conversationId = await this.ensureActiveConversationId();
		if (
			this.deps.workspaceStorageService &&
			storedMessage.attachedContext &&
			storedMessage.attachedContext.some((ref) => ref.kind === 'image')
		) {
			const promoted = await this.deps.workspaceStorageService.promoteStagedAttachments(
				conversationId,
				storedMessage.attachedContext
			);
			storedMessage.attachedContext = promoted;
			await this.deps.conversationStore.upsertMessage(conversationId, storedMessage);
		}

		const targetHarnessId = this.resolveTargetHarnessId();
		if (!targetHarnessId) {
			this.connectionState = 'error';
			this.lastErrorMessage =
				'No available agent harness was found. Install a supported CLI (e.g. agy, copilot, gemini, opencode) or configure zolari.harnesses.';
			this.recordErrorAssistantMessage(conversationId, 'antigravity', this.lastErrorMessage);
			this.postHarnessStateSync();
			return;
		}

		const existingSession = this.deps.harnessSessionManager.getActiveSession(conversationId);
		if (!existingSession || existingSession.harnessId !== targetHarnessId) {
			this.connectionState = 'connecting';
			this.lastErrorMessage = undefined;
			this.authMethods = undefined;
			this.postHarnessStateSync();
		}

		const turnInput: NormalizedTurnInput = {
			text: storedMessage.text,
			attachedContext: storedMessage.attachedContext,
			inlineMentions: storedMessage.inlineMentions,
			selectedOptions: storedMessage.selectedOptions,
		};

		try {
			const { turnId, messageId } = await this.deps.harnessSessionManager.sendPrompt(
				conversationId,
				turnInput,
				{
					harnessId: targetHarnessId,
					messageStore: this.deps.messageStore,
				}
			);

			this.selectedHarnessId = targetHarnessId;
			this.connectionState = 'ready';
			this.lastErrorMessage = undefined;
			this.authMethods = undefined;
			this.harnessConnectionStatuses.set(targetHarnessId, { status: 'ready' });

			if (messageId) {
				this.recordTurnMessageMapping(turnId, messageId);
				this.activeTurn = { messageId, turnId, harnessId: targetHarnessId };
				const placeholder = this.deps.messageStore.getMessageById(messageId);
				this.deps.postToWebview({
					type: 'turnStarted',
					messageId,
					turnId,
					harnessId: targetHarnessId,
					message: placeholder,
				});
			}

			this.postHarnessStateSync();
		} catch (error) {
			const errMsg = error instanceof Error ? error.message : String(error);
			logger.error(LOG_SCOPES.SIDE_PANEL, 'Failed to dispatch prompt to agent harness', () => ({
				harnessId: targetHarnessId,
				error: errMsg,
			}));

			if (isAuthErrorMessage(errMsg)) {
				this.connectionState = 'auth_required';
				this.lastErrorMessage = errMsg;
				this.authMethods = this.authMethods ?? [
					{
						id: 'terminal-login',
						name: `Sign in to ${this.getHarnessDisplayName(targetHarnessId)}`,
						description: 'Opens an integrated terminal to authenticate this CLI.',
					},
				];
			} else {
				this.connectionState = 'error';
				this.lastErrorMessage = errMsg;
			}

			this.recordErrorAssistantMessage(conversationId, targetHarnessId, errMsg);
			this.postHarnessStateSync();
		}
	}

	/** Executes a parallel 2-harness Arena Mode comparison and posts both side results. */
	private async handleRunArenaCompare(
		leftHarnessId: HarnessId,
		rightHarnessId: HarnessId,
		text: string
	): Promise<void> {
		const trimmed = text.trim();
		if (!trimmed) {
			return;
		}
		await this.ensureActiveConversationId();
		const userMessage = this.deps.messageStore.addMessage(trimmed);
		this.deps.postToWebview({
			type: 'messageAdded',
			message: userMessage,
		});

		const result = await this.deps.harnessSessionManager.runArenaCompare({
			leftHarnessId,
			rightHarnessId,
			input: { text: trimmed },
		});

		for (const side of [result.left, result.right]) {
			const placeholder = this.deps.messageStore.createAssistantPlaceholder({
				harnessId: side.harnessId,
				harnessDisplayName: side.displayName,
				turnId: `${result.arenaId}-${side.side}`,
				arenaMeta: {
					arenaId: result.arenaId,
					side: side.side,
					displayName: side.displayName,
					durationMs: side.durationMs,
				},
			});
			if (side.thoughts) {
				this.deps.messageStore.appendMessageDelta(placeholder.id, 'thought', side.thoughts);
			}
			const headerLine = `[Arena ${side.side.toUpperCase()} · ${side.displayName} · ${(side.durationMs / 1000).toFixed(1)}s]\n\n`;
			this.deps.messageStore.appendMessageDelta(
				placeholder.id,
				'text',
				headerLine + (side.text || '')
			);
			if (side.toolCalls.length > 0 || side.usage) {
				this.deps.messageStore.updateMessageTurnState(placeholder.id, {
					...(side.toolCalls.length > 0 ? { toolCalls: side.toolCalls } : {}),
					...(side.usage ? { usage: side.usage } : {}),
				});
			}
			const finalized = this.deps.messageStore.finalizeMessage(
				placeholder.id,
				side.status,
				side.errorMessage,
				{ durationMs: side.durationMs }
			);
			this.deps.postToWebview({
				type: 'messageAdded',
				message: finalized,
			});
		}
	}

	/** Switches the active conversation to a different agent harness and connects its session. */
	private async handleSelectHarness(harnessId: HarnessId): Promise<void> {
		if (!harnessId) {
			return;
		}
		const conversationId = await this.ensureActiveConversationId();
		this.selectedHarnessId = harnessId;
		this.connectionState = 'connecting';
		this.lastErrorMessage = undefined;
		this.authMethods = undefined;
		this.postHarnessStateSync();

		try {
			await this.deps.harnessSessionManager.ensureSession(conversationId, harnessId);
			this.connectionState = 'ready';
			this.lastErrorMessage = undefined;
			this.authMethods = undefined;
			this.harnessConnectionStatuses.set(harnessId, { status: 'ready' });
		} catch (error) {
			const errMsg = error instanceof Error ? error.message : String(error);
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to connect selected agent harness', () => ({
				harnessId,
				error: errMsg,
			}));
			if (isAuthErrorMessage(errMsg)) {
				this.connectionState = 'auth_required';
				this.harnessConnectionStatuses.set(harnessId, {
					status: 'auth_required',
					error: errMsg,
				});
				this.authMethods = [
					{
						id: 'terminal-login',
						name: `Sign in to ${this.getHarnessDisplayName(harnessId)}`,
						description: 'Opens an integrated terminal to authenticate this CLI.',
					},
				];
			} else {
				this.connectionState = 'error';
				this.harnessConnectionStatuses.set(harnessId, {
					status: 'error',
					error: errMsg,
				});
			}
			this.lastErrorMessage = errMsg;
		}

		this.postHarnessStateSync();
	}

	/**
	 * Tests connectivity for a specific harness so it transitions to `ready` (or reports
	 * `auth_required` / `error`). When testing the active harness without an in-flight turn,
	 * establishes and keeps the live session ready; otherwise probes with a temporary adapter.
	 */
	private async handleTestHarnessConnection(harnessId: HarnessId): Promise<void> {
		if (!harnessId) {
			return;
		}
		if (this.harnessConnectionStatuses.get(harnessId)?.status === 'testing') {
			return;
		}

		this.harnessConnectionStatuses.set(harnessId, { status: 'testing' });
		const targetHarnessId = this.resolveTargetHarnessId();
		const isTestingActiveHarness = harnessId === targetHarnessId && !this.activeTurn;
		if (isTestingActiveHarness) {
			this.connectionState = 'connecting';
			this.lastErrorMessage = undefined;
			this.authMethods = undefined;
		}
		this.postHarnessStateSync();

		try {
			if (isTestingActiveHarness) {
				const conversationId = await this.ensureActiveConversationId();
				await this.deps.harnessSessionManager.ensureSession(conversationId, harnessId);
				this.selectedHarnessId = harnessId;
				this.connectionState = 'ready';
				this.lastErrorMessage = undefined;
				this.authMethods = undefined;
			} else {
				const config = this.deps.harnessRegistry.getConfig(harnessId);
				const cwd =
					config?.cwd ??
					vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ??
					process.cwd();
				const adapter = await this.deps.harnessRegistry.createAdapter(harnessId);
				try {
					await adapter.connect({
						cwd,
						connectTimeoutMs: config?.connectTimeoutMs,
					});
				} finally {
					await adapter.dispose();
				}
			}

			this.harnessConnectionStatuses.set(harnessId, { status: 'ready' });
		} catch (error) {
			const errMsg = error instanceof Error ? error.message : String(error);
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Harness connection test failed', () => ({
				harnessId,
				error: errMsg,
			}));
			const authRequired = isAuthErrorMessage(errMsg);
			this.harnessConnectionStatuses.set(harnessId, {
				status: authRequired ? 'auth_required' : 'error',
				error: errMsg,
			});

			if (isTestingActiveHarness) {
				if (authRequired) {
					this.connectionState = 'auth_required';
					this.authMethods = [
						{
							id: 'terminal-login',
							name: `Sign in to ${this.getHarnessDisplayName(harnessId)}`,
							description: 'Opens an integrated terminal to authenticate this CLI.',
						},
					];
				} else {
					this.connectionState = 'error';
				}
				this.lastErrorMessage = errMsg;
			}
		}

		this.postHarnessStateSync();
	}

	/** Re-runs CLI discovery across all configured harnesses and pushes the refreshed state. */
	private async handleRefreshHarnesses(): Promise<void> {
		if (this.isRefreshingHarnesses) {
			return;
		}
		this.isRefreshingHarnesses = true;
		this.postHarnessStateSync();

		try {
			const probes = await this.deps.harnessRegistry.discoverAll();
			const availableIds = new Set(
				probes
					.filter((probe) => probe.status === 'available' || probe.status === 'unauthenticated')
					.map((probe) => probe.id)
			);
			for (const harnessId of [...this.harnessConnectionStatuses.keys()]) {
				if (!availableIds.has(harnessId)) {
					this.harnessConnectionStatuses.delete(harnessId);
				}
			}
		} catch (error) {
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to refresh harness discovery', error);
		} finally {
			this.isRefreshingHarnesses = false;
			this.postHarnessStateSync();
		}
	}

	/** Updates a dynamic session option (`model`, `mode`, `effort`) on the active harness. */
	private async handleSetHarnessOption(
		key: 'model' | 'mode' | 'effort' | string,
		value: string | boolean
	): Promise<void> {
		const conversationId = await this.ensureActiveConversationId();
		const targetHarnessId = this.resolveTargetHarnessId();
		if (!targetHarnessId) {
			return;
		}

		try {
			const session = this.deps.harnessSessionManager.getActiveSession(conversationId);
			if (!session) {
				this.connectionState = 'connecting';
				this.postHarnessStateSync();
				await this.deps.harnessSessionManager.ensureSession(conversationId, targetHarnessId);
				this.connectionState = 'ready';
			}
			await this.deps.harnessSessionManager.setSessionOption(conversationId, key, value);
		} catch (error) {
			const errMsg = error instanceof Error ? error.message : String(error);
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to update harness session option', () => ({
				key,
				value,
				error: errMsg,
			}));
			this.lastErrorMessage = errMsg;
		}

		this.postHarnessStateSync();
	}

	/** Cancels the active in-flight turn for the current conversation. */
	private async handleCancelActiveTurn(): Promise<void> {
		const conversationId = this.activeConversationId;
		if (!conversationId) {
			return;
		}
		try {
			await this.deps.harnessSessionManager.cancelActiveTurn(conversationId);
		} catch (error) {
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to cancel active harness turn', error);
		}
	}

	/** Opens an integrated VS Code terminal to authenticate the requested harness CLI. */
	private async handleTriggerHarnessLogin(
		harnessId: HarnessId,
		_authMethodId?: string
	): Promise<void> {
		await this.deps.harnessRegistry.openLoginTerminal(harnessId);
	}

	/** Resolves a pending cooperative tool approval request from the inline chat card. */
	private async handleResolveToolApproval(
		message: Extract<WebviewToExtensionMessage, { type: 'resolveToolApproval' }>
	): Promise<void> {
		this.pendingApprovals.delete(message.requestId);
		const conversationId = this.activeConversationId;
		if (!conversationId) {
			return;
		}
		const resolution: ApprovalResolution = {
			kind: 'approval',
			decision: message.decision,
			feedback: message.feedback,
			updatedInput: message.updatedInput,
		};
		await this.deps.harnessSessionManager.resolveInteraction(
			conversationId,
			message.requestId,
			resolution
		);
	}

	/** Resolves a pending structured agent question card with user-selected answers. */
	private async handleResolveAgentQuestion(
		message: Extract<WebviewToExtensionMessage, { type: 'resolveAgentQuestion' }>
	): Promise<void> {
		this.pendingQuestions.delete(message.requestId);
		const conversationId = this.activeConversationId;
		if (!conversationId) {
			return;
		}
		const resolution: UserQuestionResolution = {
			kind: 'question',
			answers: message.answers,
		};
		await this.deps.harnessSessionManager.resolveInteraction(
			conversationId,
			message.requestId,
			resolution
		);
	}

	/** Opens a native VS Code side-by-side diff editor for a proposed or applied tool diff. */
	private async handleOpenDiffPreview(toolCallId: string): Promise<void> {
		let diff = this.diffsByToolCallId.get(toolCallId);
		if (!diff) {
			// Defensive fallback: scan persisted messages in MessageStore if cache missed.
			for (const msg of this.deps.messageStore.getMessages()) {
				const found = msg.toolCalls?.find((call) => call.toolCallId === toolCallId)?.diff;
				if (found) {
					diff = found;
					this.diffsByToolCallId.set(toolCallId, found);
					break;
				}
			}
		}
		if (!diff) {
			vscode.window.showInformationMessage('No diff preview is available for this tool call.');
			return;
		}

		const baseName = path.basename(diff.filePath || 'file');
		const encodedId = encodeURIComponent(toolCallId);
		const leftUri = vscode.Uri.parse(`${ZOLARI_DIFF_SCHEME}:/before/${encodedId}/${baseName}`);
		const rightUri = vscode.Uri.parse(`${ZOLARI_DIFF_SCHEME}:/after/${encodedId}/${baseName}`);

		if (diff.oldText !== undefined || diff.newText !== undefined) {
			this.diffVirtualContents.set(leftUri.toString(), diff.oldText ?? '');
			this.diffVirtualContents.set(rightUri.toString(), diff.newText ?? '');
			await vscode.commands.executeCommand(
				'vscode.diff',
				leftUri,
				rightUri,
				`Zolari Diff: ${baseName}`
			);
			return;
		}

		if (diff.patch) {
			const doc = await vscode.workspace.openTextDocument({
				language: 'diff',
				content: diff.patch,
			});
			await vscode.window.showTextDocument(doc, { preview: true });
		}
	}

	/**
	 * Opens a native VS Code Save dialog and writes a completed assistant turn's raw
	 * harness response as a UTF-8 `.txt` file.
	 */
	private async handleDownloadHarnessResponse(
		message: Extract<WebviewToExtensionMessage, { type: 'downloadHarnessResponse' }>
	): Promise<void> {
		const stored = this.deps.messageStore.getMessageById(message.messageId);
		const content = this.resolveRawResponseText(stored, message.fallbackText);
		if (!content) {
			vscode.window.showInformationMessage('No harness response content is available to save.');
			return;
		}

		const harnessSlug = this.sanitizeFilenameSegment(
			stored?.harnessId ?? message.harnessId ?? 'harness'
		);
		const stamp = this.formatFilenameTimestamp(stored?.completedAt ?? stored?.timestamp ?? Date.now());
		const fileName = `zolari-${harnessSlug}-response-${stamp}.txt`;

		const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri;
		const defaultUri = workspaceRoot
			? vscode.Uri.joinPath(workspaceRoot, fileName)
			: vscode.Uri.file(fileName);

		try {
			const targetUri = await vscode.window.showSaveDialog({
				defaultUri,
				saveLabel: 'Save Response',
				filters: {
					'Text Files': ['txt'],
					'Markdown Files': ['md'],
					'All Files': ['*'],
				},
			});
			if (!targetUri) {
				return;
			}
			await vscode.workspace.fs.writeFile(targetUri, Buffer.from(content, 'utf8'));
			const savedName = path.basename(targetUri.fsPath || targetUri.path);
			const action = await vscode.window.showInformationMessage(
				`Saved harness response to ${savedName}.`,
				'Open File'
			);
			if (action === 'Open File') {
				const doc = await vscode.workspace.openTextDocument(targetUri);
				await vscode.window.showTextDocument(doc, { preview: false });
			}
		} catch (error) {
			const errMsg = error instanceof Error ? error.message : String(error);
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to save harness response file', () => ({
				messageId: message.messageId,
				error: errMsg,
			}));
			vscode.window.showErrorMessage(`Failed to save harness response: ${errMsg}`);
		}
	}

	/** Opens a completed assistant turn's raw harness response in an untitled VS Code editor tab. */
	private async handleOpenHarnessResponseInEditor(
		message: Extract<WebviewToExtensionMessage, { type: 'openHarnessResponseInEditor' }>
	): Promise<void> {
		const stored = this.deps.messageStore.getMessageById(message.messageId);
		const content = this.resolveRawResponseText(stored, message.fallbackText);
		if (!content) {
			vscode.window.showInformationMessage('No harness response content is available to open.');
			return;
		}
		try {
			const doc = await vscode.workspace.openTextDocument({
				language: 'plaintext',
				content,
			});
			await vscode.window.showTextDocument(doc, { preview: true });
		} catch (error) {
			const errMsg = error instanceof Error ? error.message : String(error);
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to open harness response in editor', () => ({
				messageId: message.messageId,
				error: errMsg,
			}));
		}
	}

	/** Returns the unmodified raw harness response text, falling back to thoughts or error text if empty. */
	private resolveRawResponseText(
		stored: ChatMessage | undefined,
		fallbackText?: string
	): string {
		const rawText = stored?.text || fallbackText || '';
		if (rawText) {
			return rawText;
		}
		if (stored?.thoughts) {
			return stored.thoughts;
		}
		return stored?.errorMessage ?? '';
	}

	/** Sanitizes a harness identifier for safe cross-platform export filenames. */
	private sanitizeFilenameSegment(raw: string): string {
		const cleaned = raw.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
		return cleaned || 'harness';
	}

	/** Formats an epoch timestamp as a compact `YYYYMMDD-HHMMSS` local filename stamp. */
	private formatFilenameTimestamp(epochMs: number): string {
		const d = new Date(epochMs);
		const pad = (n: number): string => String(n).padStart(2, '0');
		return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
	}

	/** Forwards normalized events emitted by {@link HarnessSessionManager} to the webview. */
	private handleHarnessEvent(event: NormalizedHarnessEvent): void {
		switch (event.type) {
			case 'session.ready': {
				this.connectionState = 'ready';
				this.lastErrorMessage = undefined;
				this.authMethods = undefined;
				this.harnessConnectionStatuses.set(event.harnessId, { status: 'ready' });
				this.postHarnessStateSync();
				break;
			}
			case 'assistant.text.delta': {
				const messageId = this.resolveMessageIdForTurn(event.turnId);
				if (messageId) {
					this.deps.postToWebview({
						type: 'assistantTextDelta',
						messageId,
						delta: event.delta,
					});
				}
				break;
			}
			case 'assistant.thought.delta': {
				const messageId = this.resolveMessageIdForTurn(event.turnId);
				if (messageId) {
					this.deps.postToWebview({
						type: 'assistantThoughtDelta',
						messageId,
						delta: event.delta,
					});
				}
				break;
			}
			case 'plan.updated': {
				const messageId = this.resolveMessageIdForTurn(event.turnId);
				if (messageId) {
					this.deps.postToWebview({
						type: 'turnPlanUpdated',
						messageId,
						steps: event.steps,
					});
				}
				break;
			}
			case 'tool.started': {
				const messageId = this.resolveMessageIdForTurn(event.turnId);
				const extractedLocations = extractRawToolLocationsSync({
					kind: event.kind,
					locations: event.locations,
					input: event.input,
					title: event.title,
				});
				const viewModel: ToolCallViewModel = {
					toolCallId: event.toolCallId,
					kind: event.kind,
					title: event.title,
					status: event.status,
					locations: extractedLocations.length > 0 ? extractedLocations : undefined,
					inputPreview: formatToolPayloadPreview(event.input),
				};
				this.toolCallsById.set(event.toolCallId, viewModel);
				if (messageId) {
					this.deps.postToWebview({
						type: 'toolCallUpdated',
						messageId,
						toolCall: viewModel,
					});
					if (extractedLocations.length > 0) {
						void this.verifyAndPatchToolLocations(
							messageId,
							event.toolCallId,
							extractedLocations
						);
					}
				}
				break;
			}
			case 'tool.updated': {
				const messageId = this.resolveMessageIdForTurn(event.turnId);
				const existing = this.toolCallsById.get(event.toolCallId);
				const resolvedKind = event.kind ?? existing?.kind ?? 'other';
				const freshLocations =
					event.locations || event.input !== undefined
						? extractRawToolLocationsSync({
								kind: resolvedKind,
								locations: event.locations,
								input: event.input,
								title: event.title ?? existing?.title,
							})
						: [];
				const resolvedLocations =
					freshLocations.length > 0 ? freshLocations : existing?.locations;
				const updated: ToolCallViewModel = {
					toolCallId: event.toolCallId,
					kind: event.kind ?? existing?.kind ?? 'other',
					title: event.title ?? existing?.title ?? 'Tool call',
					status: event.status ?? existing?.status ?? 'running',
					locations: resolvedLocations,
					hasDiff: existing?.hasDiff,
					diffFilePath: existing?.diffFilePath,
					inputPreview: formatToolPayloadPreview(event.input) ?? existing?.inputPreview,
					outputPreview: formatToolPayloadPreview(event.output) ?? existing?.outputPreview,
				};
				this.toolCallsById.set(event.toolCallId, updated);
				if (messageId) {
					this.deps.postToWebview({
						type: 'toolCallUpdated',
						messageId,
						toolCall: updated,
					});
					if (freshLocations.length > 0) {
						void this.verifyAndPatchToolLocations(
							messageId,
							event.toolCallId,
							freshLocations
						);
					}
				}
				break;
			}
			case 'tool.completed': {
				const messageId = this.resolveMessageIdForTurn(event.turnId);
				const existing = this.toolCallsById.get(event.toolCallId);
				const freshLocations = event.locations
					? extractRawToolLocationsSync({
							kind: existing?.kind ?? 'other',
							locations: event.locations,
							title: existing?.title,
						})
					: [];
				const resolvedLocations =
					freshLocations.length > 0 ? freshLocations : existing?.locations;
				const completed: ToolCallViewModel = {
					toolCallId: event.toolCallId,
					kind: existing?.kind ?? 'other',
					title: existing?.title ?? 'Tool call',
					status: event.status,
					locations: resolvedLocations,
					hasDiff: existing?.hasDiff,
					diffFilePath: existing?.diffFilePath,
					inputPreview: existing?.inputPreview,
					outputPreview: formatToolPayloadPreview(event.output) ?? existing?.outputPreview,
				};
				this.toolCallsById.set(event.toolCallId, completed);
				if (messageId) {
					this.deps.postToWebview({
						type: 'toolCallUpdated',
						messageId,
						toolCall: completed,
					});
					if (freshLocations.length > 0) {
						void this.verifyAndPatchToolLocations(
							messageId,
							event.toolCallId,
							freshLocations
						);
					}
				}
				break;
			}
			case 'diff.proposed':
			case 'diff.applied': {
				this.diffsByToolCallId.set(event.toolCallId, event.diff);
				const messageId = this.resolveMessageIdForTurn(event.turnId);
				const existing = this.toolCallsById.get(event.toolCallId);
				const updated: ToolCallViewModel = {
					toolCallId: event.toolCallId,
					kind: existing?.kind ?? 'edit',
					title: existing?.title ?? `Edit ${path.basename(event.diff.filePath)}`,
					status: existing?.status ?? (event.type === 'diff.applied' ? 'completed' : 'running'),
					locations: existing?.locations,
					hasDiff: true,
					diffFilePath: event.diff.filePath,
					inputPreview: existing?.inputPreview,
					outputPreview: existing?.outputPreview,
				};
				this.toolCallsById.set(event.toolCallId, updated);
				if (messageId) {
					this.deps.postToWebview({
						type: 'toolCallUpdated',
						messageId,
						toolCall: updated,
					});
				}
				break;
			}
			case 'interaction.approval_requested': {
				const messageId =
					this.resolveMessageIdForTurn(event.turnId) ?? this.activeTurn?.messageId;
				if (messageId) {
					const request: ToolApprovalViewModel = {
						requestId: event.requestId,
						kind: event.kind,
						title: event.title,
						details: event.details,
						options: event.options,
						canModifyInput: event.canModifyInput,
					};
					this.pendingApprovals.set(event.requestId, { messageId, request });
					this.deps.postToWebview({
						type: 'toolApprovalRequested',
						messageId,
						request,
					});
				}
				break;
			}
			case 'interaction.question_requested': {
				const messageId =
					this.resolveMessageIdForTurn(event.turnId) ?? this.activeTurn?.messageId;
				if (messageId) {
					const request: AgentQuestionViewModel = {
						requestId: event.requestId,
						questions: event.questions,
					};
					this.pendingQuestions.set(event.requestId, { messageId, request });
					this.deps.postToWebview({
						type: 'agentQuestionRequested',
						messageId,
						request,
					});
				}
				break;
			}
			case 'usage.updated': {
				if (event.usage.contextWindow) {
					this.lastContextWindow = event.usage.contextWindow;
					if (this.activeConversationId) {
						void this.deps.conversationStore.updateThreadMetadata(
							this.activeConversationId,
							{ lastContextWindow: event.usage.contextWindow }
						);
					}
				}
				const messageId =
					(event.turnId ? this.resolveMessageIdForTurn(event.turnId) : undefined) ??
					this.activeTurn?.messageId ??
					this.lastCompletedTurnMessageId;
				const turnUsage = event.usage.turnUsage ?? event.usage.cumulativeUsage;
				if (messageId && (turnUsage || event.usage.costUsd !== undefined)) {
					this.deps.messageStore.mergeMessageUsage(messageId, {
						...(turnUsage?.inputTokens !== undefined
							? { inputTokens: turnUsage.inputTokens }
							: {}),
						...(turnUsage?.cachedInputTokens !== undefined
							? { cachedInputTokens: turnUsage.cachedInputTokens }
							: {}),
						...(turnUsage?.outputTokens !== undefined
							? { outputTokens: turnUsage.outputTokens }
							: {}),
						...(turnUsage?.reasoningTokens !== undefined
							? { reasoningTokens: turnUsage.reasoningTokens }
							: {}),
						...(event.usage.costUsd ?? turnUsage?.costUsd !== undefined
							? { costUsd: event.usage.costUsd ?? turnUsage?.costUsd }
							: {}),
					});
				}
				if (turnUsage || event.usage.contextWindow) {
					this.deps.postToWebview({
						type: 'turnUsageUpdated',
						messageId,
						usage: {
							inputTokens: turnUsage?.inputTokens ?? 0,
							cachedInputTokens: turnUsage?.cachedInputTokens ?? 0,
							outputTokens: turnUsage?.outputTokens ?? 0,
							reasoningTokens: turnUsage?.reasoningTokens,
							costUsd: event.usage.costUsd ?? turnUsage?.costUsd,
							contextWindowUsed: event.usage.contextWindow?.used,
							contextWindowSize: event.usage.contextWindow?.size,
						},
					});
				}
				break;
			}
			case 'turn.completed': {
				const messageId = this.resolveMessageIdForTurn(event.turnId);
				const finalMessage = messageId
					? this.deps.messageStore.getMessageById(messageId)
					: undefined;
				const mappedStatus =
					event.status === 'success'
						? 'completed'
						: event.status === 'cancelled'
							? 'cancelled'
							: 'error';

				if (this.activeTurn?.turnId === event.turnId) {
					this.activeTurn = undefined;
				}
				if (messageId) {
					this.lastCompletedTurnMessageId = messageId;
					this.deps.postToWebview({
						type: 'turnCompleted',
						messageId,
						turnId: event.turnId,
						status: mappedStatus,
						finalMessage,
						errorMessage: event.error,
					});
				}
				this.postHarnessStateSync();
				break;
			}
			case 'harness.auth_required': {
				this.connectionState = 'auth_required';
				this.authMethods = event.authMethods;
				this.lastErrorMessage =
					event.message ??
					`${this.getHarnessDisplayName(event.harnessId)} requires authentication before sending prompts.`;
				this.harnessConnectionStatuses.set(event.harnessId, {
					status: 'auth_required',
					error: this.lastErrorMessage,
				});
				this.postHarnessStateSync();
				break;
			}
			case 'harness.error': {
				this.lastErrorMessage = event.message;
				if (event.fatal) {
					const authRequired = isAuthErrorMessage(event.message);
					this.connectionState = authRequired ? 'auth_required' : 'error';
					this.harnessConnectionStatuses.set(event.harnessId, {
						status: authRequired ? 'auth_required' : 'error',
						error: event.message,
					});
				}
				this.postHarnessStateSync();
				break;
			}
			default:
				break;
		}
	}

	/** Single-flight hydration of the active conversation thread into `MessageStore` and diff cache. */
	private hydrateConversationIfNeeded(): Promise<void> {
		if (!this.hydrationPromise) {
			this.hydrationPromise = this.performHydration().catch((error) => {
				this.hydrationPromise = undefined;
				throw error;
			});
		}
		return this.hydrationPromise;
	}

	/** Performs one-time active-thread load, `MessageStore` hydration, and diff cache warm-up. */
	private async performHydration(): Promise<void> {
		await this.deps.conversationStore.initialize();
		const thread = await this.deps.conversationStore.getOrCreateActiveThread();
		this.activeConversationId = thread.id;
		if (thread.harnessId && !this.selectedHarnessId) {
			this.selectedHarnessId = thread.harnessId as HarnessId;
		}
		if (thread.lastContextWindow && !this.lastContextWindow) {
			this.lastContextWindow = { ...thread.lastContextWindow };
		}
		if (this.deps.messageStore.getMessages().length === 0 && thread.messages.length > 0) {
			this.deps.messageStore.replaceMessages(thread.messages);
		}
		this.rehydrateDiffCacheFromMessages(this.deps.messageStore.getMessages());
	}

	/** Ensures an active conversation thread exists and returns its ID. */
	private async ensureActiveConversationId(): Promise<string> {
		await this.hydrateConversationIfNeeded();
		if (this.activeConversationId) {
			return this.activeConversationId;
		}
		const thread = await this.deps.conversationStore.getOrCreateActiveThread();
		this.activeConversationId = thread.id;
		return thread.id;
	}

	/** Resolves the target harness ID from explicit user selection, thread metadata, or discovery. */
	private resolveTargetHarnessId(): HarnessId | undefined {
		if (this.selectedHarnessId) {
			return this.selectedHarnessId;
		}
		const activeSession = this.activeConversationId
			? this.deps.harnessSessionManager.getActiveSession(this.activeConversationId)
			: undefined;
		if (activeSession) {
			return activeSession.harnessId;
		}
		const probes = this.deps.harnessRegistry.getCachedProbes();
		const firstAvailable = probes.find((probe) => probe.status === 'available');
		if (firstAvailable) {
			return firstAvailable.id;
		}
		return this.deps.harnessRegistry.getConfigs().find((cfg) => cfg.enabled)?.id;
	}

	/** Resolves a human-friendly display name for a harness ID. */
	private getHarnessDisplayName(harnessId: HarnessId): string {
		return this.deps.harnessRegistry.getConfig(harnessId)?.displayName ?? harnessId;
	}

	/** Resolves the `MessageStore` message ID corresponding to an active or recent turn ID. */
	private resolveMessageIdForTurn(turnId: string): string | undefined {
		return (
			this.turnToMessageId.get(turnId) ??
			(this.activeTurn?.turnId === turnId ? this.activeTurn.messageId : undefined)
		);
	}

	/** Records a finalized error assistant bubble so connection or auth failures appear in-thread. */
	private recordErrorAssistantMessage(
		_conversationId: string,
		harnessId: HarnessId,
		errorMessage: string
	): void {
		const placeholder = this.deps.messageStore.createAssistantPlaceholder({
			harnessId,
			turnId: `error-${Date.now()}`,
		});
		const finalized = this.deps.messageStore.finalizeMessage(
			placeholder.id,
			'error',
			errorMessage
		);
		this.deps.postToWebview({
			type: 'messageAdded',
			message: finalized,
		});
	}

	/** Builds and posts a complete {@link HarnessStateSnapshot} to the webview. */
	private postHarnessStateSync(): void {
		const activeSession: ActiveSessionSnapshot | undefined = this.activeConversationId
			? this.deps.harnessSessionManager.getActiveSession(this.activeConversationId)
			: undefined;

		const availableHarnesses = this.buildHarnessSummaryList();
		const activeHarnessId =
			activeSession?.harnessId ?? this.resolveTargetHarnessId() ?? availableHarnesses[0]?.id;

		const authMethodsView: HarnessAuthMethodView[] | undefined = this.authMethods?.map(
			(method) => ({
				id: method.id,
				name: method.name,
				description: method.description,
			})
		);

		const snapshot: HarnessStateSnapshot = {
			activeHarnessId,
			availableHarnesses,
			capabilities: toWebviewCapabilities(activeSession?.capabilities),
			models: (activeSession?.sessionInfo.models ?? []).map((item) => ({
				id: item.id,
				label: item.label,
				description: item.description,
			})),
			currentModelId: activeSession?.sessionInfo.currentModelId,
			modes: (activeSession?.sessionInfo.modes ?? []).map((item) => ({
				id: item.id,
				label: item.label,
				description: item.description,
			})),
			currentModeId: activeSession?.sessionInfo.currentModeId,
			effortLevels: (activeSession?.sessionInfo.effortLevels ?? []).map((item) => ({
				id: item.id,
				label: item.label,
				description: item.description,
			})),
			currentEffortId: activeSession?.sessionInfo.currentEffortId,
			slashCommands: (activeSession?.sessionInfo.slashCommands ?? []).map((cmd) => ({
				name: cmd.name,
				description: cmd.description,
			})),
			connectionState: activeSession ? 'ready' : this.connectionState,
			authMethods: authMethodsView,
			errorMessage: this.lastErrorMessage,
			activeTurn: this.activeTurn ? { ...this.activeTurn } : undefined,
			contextWindow: this.lastContextWindow,
			isRefreshingHarnesses: this.isRefreshingHarnesses,
		};

		this.deps.postToWebview({
			type: 'syncHarnessState',
			...snapshot,
		});
	}

	/** Asynchronously verifies tool call file locations and posts a lightweight patch when resolved metadata changes. */
	private async verifyAndPatchToolLocations(
		messageId: string,
		toolCallId: string,
		rawLocations: readonly VerifiedToolLocation[]
	): Promise<void> {
		try {
			const sessionCwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
			const verified = await this.locationVerifier.verifyLocations(rawLocations, sessionCwd);
			const current = this.toolCallsById.get(toolCallId);
			if (!current) {
				return;
			}
			const existing = current.locations ?? [];
			const changed =
				existing.length !== verified.length ||
				verified.some(
					(loc, idx) =>
						existing[idx]?.path !== loc.path ||
						existing[idx]?.line !== loc.line ||
						existing[idx]?.displayPath !== loc.displayPath ||
						existing[idx]?.verified !== loc.verified
				);
			if (!changed) {
				return;
			}
			const patched: ToolCallViewModel = {
				...current,
				locations: verified,
			};
			this.toolCallsById.set(toolCallId, patched);
			this.deps.messageStore.patchToolCallLocations(messageId, toolCallId, verified);
			this.deps.postToWebview({
				type: 'toolCallUpdated',
				messageId,
				toolCall: patched,
			});
		} catch (error) {
			logger.debug(LOG_SCOPES.SIDE_PANEL, 'Tool location verification failed', () => ({
				toolCallId,
				error,
			}));
		}
	}

	/** Combines configured harnesses with cached CLI probe statuses for the Agent dropdown. */
	private buildHarnessSummaryList(): HarnessSummaryView[] {
		const configs = this.deps.harnessRegistry.getConfigs().filter((cfg) => cfg.enabled);
		const probeById = new Map(
			this.deps.harnessRegistry.getCachedProbes().map((probe) => [probe.id, probe])
		);
		const activeSession = this.activeConversationId
			? this.deps.harnessSessionManager.getActiveSession(this.activeConversationId)
			: undefined;

		return configs.map((cfg) => {
			const probe = probeById.get(cfg.id);
			let mappedStatus: HarnessSummaryView['status'] = 'not_installed';
			if (probe?.status === 'available' || probe?.status === 'unauthenticated') {
				mappedStatus = 'available';
			} else if (probe?.status === 'error') {
				mappedStatus = 'error';
			}

			const trackedConnection = this.harnessConnectionStatuses.get(cfg.id);
			let connectionStatus: HarnessItemConnectionStatus = trackedConnection?.status ?? 'untested';
			let connectionError = trackedConnection?.error;
			if (activeSession?.harnessId === cfg.id && connectionStatus !== 'testing') {
				connectionStatus = 'ready';
				connectionError = undefined;
			} else if (probe?.status === 'unauthenticated' && connectionStatus === 'untested') {
				connectionStatus = 'auth_required';
				connectionError = 'Sign in required';
			}

			return {
				id: cfg.id,
				displayName: cfg.displayName,
				status: mappedStatus,
				version: probe?.version,
				error:
					probe?.status === 'unauthenticated'
						? 'Sign in required'
						: probe?.errorMessage,
				connectionStatus,
				connectionError,
			};
		});
	}

	/** Wires unified `MessageStore` lifecycle hooks to `ConversationStore` with tiered durability cadence. */
	private attachPersistenceHooks(): void {
		this.deps.messageStore.setMutationHooks({
			onMessageAdded: (message) => {
				void this.persistMessageAsync(message);
			},
			onDeltaDirty: (messageId) => {
				if (!this.checkpointTimers.has(messageId)) {
					this.scheduleCheckpointTimer(
						messageId,
						WORKSPACE_STORAGE.LIMITS.STREAM_CHECKPOINT_INTERVAL_MS,
						'checkpoint'
					);
				}
			},
			onMessageMutated: (message, reason) => {
				if (reason === 'turn_state') {
					this.scheduleCheckpointTimer(
						message.id,
						WORKSPACE_STORAGE.LIMITS.TURN_STATE_DEBOUNCE_MS,
						'checkpoint'
					);
				} else {
					this.scheduleCheckpointTimer(
						message.id,
						WORKSPACE_STORAGE.LIMITS.ENRICHMENT_DEBOUNCE_MS,
						'enrichment'
					);
				}
			},
			onMessageFinalized: (message) => {
				this.cancelCheckpointTimer(message.id);
				void this.persistMessageAsync(message);
			},
		});
	}

	/** Arms or replaces a per-message debounced persistence timer (`checkpoint` vs `enrichment`). */
	private scheduleCheckpointTimer(
		messageId: string,
		delayMs: number,
		mode: 'checkpoint' | 'enrichment'
	): void {
		const existing = this.checkpointTimers.get(messageId);
		if (existing) {
			clearTimeout(existing.timer);
		}
		const timer = setTimeout(() => {
			this.checkpointTimers.delete(messageId);
			const current = this.deps.messageStore.getMessageById(messageId);
			if (!current) {
				return;
			}
			const snapshot = cloneChatMessage(current);
			if (mode === 'checkpoint') {
				void this.checkpointMessageAsync(snapshot);
			} else {
				void this.persistMessageAsync(snapshot);
			}
		}, delayMs);
		this.checkpointTimers.set(messageId, { timer, mode });
	}

	/** Cancels any pending debounced persistence timer for a message ID. */
	private cancelCheckpointTimer(messageId: string): void {
		const existing = this.checkpointTimers.get(messageId);
		if (existing) {
			clearTimeout(existing.timer);
			this.checkpointTimers.delete(messageId);
		}
	}

	/** Persists a full message update (`<id>.json` + `index.json`) to the active conversation thread. */
	private async persistMessageAsync(message: ChatMessage): Promise<void> {
		try {
			const conversationId = await this.ensureActiveConversationId();
			await this.deps.conversationStore.upsertMessage(conversationId, message);
		} catch (error) {
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to persist message to ConversationStore', () => ({
				messageId: message.id,
				error: error instanceof Error ? error.message : String(error),
			}));
		}
	}

	/** Persists a mid-stream checkpoint (`<id>.json` only, zero `index.json` churn). */
	private async checkpointMessageAsync(message: ChatMessage): Promise<void> {
		try {
			const conversationId = await this.ensureActiveConversationId();
			await this.deps.conversationStore.checkpointMessage(conversationId, message);
		} catch (error) {
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to checkpoint message to ConversationStore', () => ({
				messageId: message.id,
				error: error instanceof Error ? error.message : String(error),
			}));
		}
	}

	/** Records a turn-to-message mapping in a bounded 20-entry LRU map for late `usage.updated` events. */
	private recordTurnMessageMapping(turnId: string, messageId: string): void {
		this.turnToMessageId.delete(turnId);
		this.turnToMessageId.set(turnId, messageId);
		while (this.turnToMessageId.size > 20) {
			const oldestKey = this.turnToMessageId.keys().next().value;
			if (!oldestKey) {
				break;
			}
			this.turnToMessageId.delete(oldestKey);
		}
	}

	/** Rehydrates `diffsByToolCallId` from persisted `ChatMessage.toolCalls[]` so reload `"View Diff"` works. */
	private rehydrateDiffCacheFromMessages(messages: readonly ChatMessage[]): void {
		for (const msg of messages) {
			if (!msg.toolCalls) {
				continue;
			}
			for (const call of msg.toolCalls) {
				if (call.diff) {
					this.diffsByToolCallId.set(call.toolCallId, { ...call.diff });
				}
			}
		}
	}

	/**
	 * Prepares messages for webview hydration by computing least-privilege `webviewUri`
	 * for `ImageContextReference` items strictly inside `attachmentsRootUri` and flagging
	 * missing files without ever reading arbitrary `ref.path` locations.
	 */
	private async prepareMessagesForWebview(
		messages: readonly ChatMessage[]
	): Promise<ChatMessage[]> {
		const storage = this.deps.workspaceStorageService;
		const webview = this.deps.getWebview?.();
		if (!storage || !webview) {
			return messages.map(cloneChatMessage);
		}
		const prepared: ChatMessage[] = [];
		for (const msg of messages) {
			const cloned = cloneChatMessage(msg);
			if (cloned.attachedContext) {
				cloned.attachedContext = await this.hydrateContextRefsForWebview(
					cloned.attachedContext,
					storage,
					webview
				);
			}
			if (cloned.references) {
				cloned.references = await this.hydrateContextRefsForWebview(
					cloned.references,
					storage,
					webview
				);
			}
			prepared.push(cloned);
		}
		return prepared;
	}

	/** Hydrates `ImageContextReference` items with `webviewUri` or `missing: true`. */
	private async hydrateContextRefsForWebview(
		refs: ContextReference[],
		storage: WorkspaceStorageService,
		webview: vscode.Webview
	): Promise<ContextReference[]> {
		const attachmentsRoot = storage.getAttachmentsRootUri();
		const hydrated: ContextReference[] = [];
		for (const ref of refs) {
			if (ref.kind !== 'image') {
				hydrated.push(ref);
				continue;
			}
			const webviewUri = storage.resolveAttachmentWebviewUri(webview, ref);
			if (!webviewUri || !attachmentsRoot || !ref.attachmentRelPath) {
				hydrated.push({
					...ref,
					webviewUri: undefined,
					dataUrlPreview: undefined,
					missing: true,
				});
				continue;
			}
			let exists = true;
			if (attachmentsRoot.scheme === 'file') {
				const segments = ref.attachmentRelPath.replace(/\\/g, '/').split('/').filter(Boolean);
				const diskPath = path.join(attachmentsRoot.fsPath, ...segments);
				try {
					await fs.stat(diskPath);
				} catch {
					exists = false;
				}
			}
			hydrated.push({
				...ref,
				webviewUri: exists ? webviewUri : undefined,
				dataUrlPreview: exists ? webviewUri : undefined,
				missing: !exists,
			});
		}
		return hydrated;
	}
}
