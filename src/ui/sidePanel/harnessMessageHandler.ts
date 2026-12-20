import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import { LOG_SCOPES, WORKSPACE_STORAGE } from '../../constants';
import {
	createDefaultHarnessCapabilities,
	translateToXmlEnvelope,
	type ActiveSessionSnapshot,
	type ApprovalResolution,
	type ConversationHarnessEvent,
	type HarnessCapabilities,
	type HarnessId,
	type HarnessRegistry,
	type HarnessSessionManager,
	type NormalizedTurnInput,
	type UserQuestionResolution,
} from '../../harness';
import type { ContextReference } from '../../stateStore/context';
import {
	ConversationRuntimeRegistry,
	type ConversationRuntime,
} from '../../stateStore/conversationRuntimeRegistry';
import { isSubstantiveMessage } from '../../stateStore/conversationSerializer';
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
	/** Optional legacy fallback store; prefer injecting `runtimeRegistry`. */
	messageStore?: MessageStore;
	/** Per-conversation runtime isolation registry. Created automatically if omitted. */
	runtimeRegistry?: ConversationRuntimeRegistry;
	harnessRegistry: HarnessRegistry;
	harnessSessionManager: HarnessSessionManager;
	workspaceStorageService?: WorkspaceStorageService;
	getWebview?: () => vscode.Webview | undefined;
	postToWebview: (message: ExtensionToWebviewMessage) => void;
	/** Called whenever a conversation's activity status, unread flag, or metadata changes. */
	onConversationStatusChanged?: (conversationId: string) => void;
	/** Called during atomic hydration to emit `syncAttachedContext` + `syncChatSelections` in canonical order. */
	onActiveConversationContextSync?: (conversationId: string) => void;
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
 * {@link HarnessRegistry}, {@link ConversationRuntimeRegistry}, and {@link ConversationStore}.
 * Enforces strict per-`conversationId` isolation so background threads stream and queue
 * approvals without corrupting the active thread's DOM.
 */
export class HarnessMessageHandler implements vscode.Disposable {
	private readonly deps: HarnessMessageHandlerDeps;
	private readonly runtimeRegistry: ConversationRuntimeRegistry;
	private readonly eventSubscription: vscode.Disposable;
	private readonly diffProviderDisposable: vscode.Disposable | undefined;
	private readonly diffVirtualContents = new Map<string, string>();
	private readonly locationVerifier = new ToolLocationVerifier();

	private activeConversationId: string | undefined;
	private switchGeneration = 0;
	private lastSelectedHarnessId: HarnessId | undefined;
	private readonly harnessConnectionStatuses = new Map<
		HarnessId,
		{ status: HarnessItemConnectionStatus; error?: string }
	>();
	private isRefreshingHarnesses = false;
	private hydrationPromise?: Promise<void>;
	private readonly checkpointTimers = new Map<
		string,
		{ conversationId: string; messageId: string; timer: NodeJS.Timeout; mode: 'checkpoint' | 'enrichment' }
	>();

	/** Creates a harness bridge handler and subscribes to tagged session manager events. */
	public constructor(deps: HarnessMessageHandlerDeps) {
		this.deps = deps;
		this.runtimeRegistry = deps.runtimeRegistry ?? new ConversationRuntimeRegistry();
		this.runtimeRegistry.setMessageHooksFactory((conversationId) =>
			this.createPersistenceHooksForConversation(conversationId)
		);
		this.deps.harnessSessionManager.setHasPendingInteractionPredicate((conversationId) =>
			this.runtimeRegistry.hasPendingInteraction(conversationId)
		);
		this.eventSubscription = this.deps.harnessSessionManager.onEvent((taggedEvent) => {
			this.handleHarnessEvent(taggedEvent);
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

	/** Returns the currently active conversation ID, if hydrated. */
	public getActiveConversationId(): string | undefined {
		return this.activeConversationId;
	}

	/** Returns the current monotonic switch generation token. */
	public getSwitchGeneration(): number {
		return this.switchGeneration;
	}

	/** Returns the most recently selected harness ID across conversations (for new draft inheritance). */
	public getLastSelectedHarnessId(): HarnessId | undefined {
		return this.lastSelectedHarnessId;
	}

	/** Returns the {@link ConversationRuntimeRegistry} backing this handler. */
	public getRuntimeRegistry(): ConversationRuntimeRegistry {
		return this.runtimeRegistry;
	}

	/** Cancels all pending debounced checkpoint/enrichment timers for a deleted conversation. */
	public cancelPersistenceTimers(conversationId: string): void {
		for (const [key, entry] of [...this.checkpointTimers.entries()]) {
			if (entry.conversationId === conversationId) {
				clearTimeout(entry.timer);
				this.checkpointTimers.delete(key);
			}
		}
	}

	/** Synchronously cancels pending checkpoint/enrichment timers and queues their latest snapshots for flush. */
	public flushPendingCheckpointsSync(): void {
		for (const [key, entry] of [...this.checkpointTimers.entries()]) {
			clearTimeout(entry.timer);
			this.checkpointTimers.delete(key);
			const runtime = this.runtimeRegistry.get(entry.conversationId);
			const snapshot = runtime?.messageStore.getMessageById(entry.messageId);
			if (!snapshot) {
				continue;
			}
			const cloned = cloneChatMessage(snapshot);
			if (entry.mode === 'checkpoint') {
				void this.checkpointMessageAsync(entry.conversationId, cloned);
			} else {
				void this.persistMessageAsync(entry.conversationId, cloned);
			}
		}
	}

	/** Disposes the session manager event subscription, timers, and virtual diff provider. */
	public dispose(): void {
		this.flushPendingCheckpointsSync();
		this.deps.harnessSessionManager.setHasPendingInteractionPredicate(undefined);
		this.runtimeRegistry.setMessageHooksFactory(undefined);
		this.eventSubscription.dispose();
		this.diffProviderDisposable?.dispose();
		this.diffVirtualContents.clear();
		this.locationVerifier.clear();
	}

	/** Pushes refreshed harness discovery results and persisted messages once startup init finishes. */
	public notifyDiscoveryReady(): void {
		void this.hydrateConversationIfNeeded().then(() => {
			if (this.activeConversationId) {
				this.postHarnessStateSync(this.activeConversationId);
				this.deps.onConversationStatusChanged?.(this.activeConversationId);
			}
		});
	}

	/**
	 * Re-hydrates the webview on `ready` using the canonical atomic hydration sequence
	 * (`activeConversationChanged` -> `syncHarnessState` -> `syncMessages` -> context -> pending interactions).
	 */
	public async syncToWebview(): Promise<void> {
		await this.hydrateConversationIfNeeded();
		const conversationId = await this.ensureActiveConversationId();
		this.switchGeneration += 1;
		await this.activateConversation(conversationId, this.switchGeneration);
	}

	/**
	 * Atomically activates and hydrates `conversationId` into the webview under `switchGeneration`:
	 * 1. Flushes active delta buffer synchronously before snapshotting
	 * 2. Emits `activeConversationChanged`
	 * 3. Emits `syncHarnessState` (so friendly harness/model labels resolve before rendering)
	 * 4. Emits `syncMessages` (with `syncedDeltaSeqByMessageId` and strict attachment webview URIs)
	 * 5. Emits `syncAttachedContext` + `syncChatSelections`
	 * 6. Replays unresolved `toolApprovalRequested` and `agentQuestionRequested` for this thread only
	 */
	public async activateConversation(
		conversationId: string,
		switchGeneration: number
	): Promise<void> {
		this.activeConversationId = conversationId;
		this.switchGeneration = switchGeneration;
		this.runtimeRegistry.setActiveConversationId(conversationId);

		const thread = await this.deps.conversationStore.loadThread(conversationId);
		if (switchGeneration !== this.switchGeneration || this.activeConversationId !== conversationId) {
			return;
		}

		const runtime = thread
			? this.runtimeRegistry.hydrateMessagesIfNeeded(conversationId, thread)
			: this.runtimeRegistry.getOrCreate(conversationId);
		this.rehydrateDiffCacheFromMessages(runtime, runtime.messageStore.getMessages());
		runtime.unreadCompletion = false;

		if (runtime.selectedHarnessId) {
			this.lastSelectedHarnessId = runtime.selectedHarnessId;
		}

		// Flush any buffered streaming tokens synchronously BEFORE snapshotting MessageStore.
		this.deps.harnessSessionManager.flushActiveDeltaBuffer(conversationId);

		const messages = runtime.messageStore.getMessages();
		const substantiveCount = messages.filter(isSubstantiveMessage).length;
		const isEmptyDraft =
			substantiveCount === 0 &&
			!runtime.activeTurn &&
			runtime.contextStore.getItems().length === 0 &&
			(thread?.titleSource ?? 'default') === 'default';

		this.deps.postToWebview({
			type: 'activeConversationChanged',
			conversationId,
			switchGeneration,
			title: thread?.title ?? 'New chat',
			titleSource: thread?.titleSource ?? 'default',
			isEmptyDraft,
			isStreaming: runtime.activeTurn !== undefined,
		});

		this.postHarnessStateSync(conversationId, switchGeneration);

		const syncedDeltaSeqByMessageId =
			this.runtimeRegistry.getSyncedDeltaSeqSnapshot(conversationId);
		const preparedMessages = await this.prepareMessagesForWebview(messages);
		if (switchGeneration !== this.switchGeneration || this.activeConversationId !== conversationId) {
			return;
		}

		this.deps.postToWebview({
			type: 'syncMessages',
			conversationId,
			switchGeneration,
			syncedDeltaSeqByMessageId,
			messages: preparedMessages,
		});

		this.deps.onActiveConversationContextSync?.(conversationId);

		for (const pending of runtime.pendingApprovals.values()) {
			this.deps.postToWebview({
				type: 'toolApprovalRequested',
				conversationId,
				switchGeneration,
				messageId: pending.messageId,
				request: pending.request,
			});
		}
		for (const pending of runtime.pendingQuestions.values()) {
			this.deps.postToWebview({
				type: 'agentQuestionRequested',
				conversationId,
				switchGeneration,
				messageId: pending.messageId,
				request: pending.request,
			});
		}

		this.deps.onConversationStatusChanged?.(conversationId);
	}

	/**
	 * Routes harness-specific webview messages (`selectHarness`, `testHarnessConnection`,
	 * `refreshHarnesses`, `setHarnessOption`, `cancelActiveTurn`, `triggerHarnessLogin`, etc.).
	 * Returns `true` when handled.
	 */
	public handleWebviewMessage(message: WebviewToExtensionMessage): boolean {
		switch (message.type) {
			case 'selectHarness': {
				void this.handleSelectHarness(
					message.harnessId as HarnessId,
					message.conversationId,
					message.forceCancelActiveTurn
				);
				return true;
			}
			case 'cancelQueuedSwitch': {
				void this.handleCancelQueuedSwitch(message.conversationId);
				return true;
			}
			case 'revertFailedHarnessSwitch': {
				void this.handleRevertFailedHarnessSwitch(message.conversationId);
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
				void this.handleSetHarnessOption(
					message.key,
					message.value,
					message.conversationId,
					message.forceCancelActiveTurn
				);
				return true;
			}
			case 'cancelActiveTurn': {
				void this.handleCancelActiveTurn(message.conversationId);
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
				void this.handleOpenDiffPreview(message.toolCallId, message.conversationId);
				return true;
			}
			case 'runArenaCompare': {
				void this.handleRunArenaCompare(
					message.leftHarnessId as HarnessId,
					message.rightHarnessId as HarnessId,
					message.text,
					message.conversationId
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
	 * Ensures the target conversation is initialized and hydrated before mutating its
	 * `MessageStore`, preventing pre-hydration `sendMessage` from overwriting disk history.
	 */
	public async ensureConversationHydrated(requestedConversationId?: string): Promise<string> {
		await this.hydrateConversationIfNeeded();
		const targetId = requestedConversationId ?? (await this.ensureActiveConversationId());
		const loaded = await this.deps.conversationStore.loadThread(targetId);
		if (loaded) {
			const runtime = this.runtimeRegistry.hydrateMessagesIfNeeded(targetId, loaded);
			this.rehydrateDiffCacheFromMessages(runtime, runtime.messageStore.getMessages());
			return targetId;
		}
		return this.ensureActiveConversationId();
	}

	/**
	 * Persists a newly submitted user prompt into the target conversation thread
	 * and dispatches it to that conversation's agent harness for live streaming.
	 */
	public async handlePromptSubmission(
		storedMessage: ChatMessage,
		requestedConversationId?: string
	): Promise<void> {
		const conversationId = await this.ensureConversationHydrated(requestedConversationId);
		const runtime = this.runtimeRegistry.getOrCreate(conversationId);

		const stagingPrefix = `${WORKSPACE_STORAGE.STAGING_SUBDIR}/`;
		if (
			this.deps.workspaceStorageService &&
			storedMessage.attachedContext &&
			storedMessage.attachedContext.some(
				(ref) =>
					(ref.kind === 'image' || ref.kind === 'file') &&
					ref.attachmentRelPath?.startsWith(stagingPrefix)
			)
		) {
			const promoted = await this.deps.workspaceStorageService.promoteStagedAttachments(
				conversationId,
				storedMessage.attachedContext
			);
			storedMessage.attachedContext = promoted;
			await this.deps.conversationStore.upsertMessage(conversationId, storedMessage);
			if (conversationId === this.activeConversationId) {
				const prepared = await this.prepareMessagesForWebview([storedMessage]);
				if (prepared[0]) {
					this.deps.postToWebview({
						type: 'messageUpdated',
						conversationId,
						switchGeneration: this.switchGeneration,
						message: prepared[0],
					});
				}
			}
		}

		const targetHarnessId = this.resolveTargetHarnessId(conversationId);
		if (!targetHarnessId) {
			runtime.connectionState = 'error';
			runtime.lastErrorMessage =
				'No available agent harness was found. Install a supported CLI (e.g. agy, copilot, gemini, opencode) or configure zolari.harnesses.';
			this.recordErrorAssistantMessage(conversationId, 'antigravity', runtime.lastErrorMessage);
			this.postHarnessStateSyncIfActive(conversationId);
			this.deps.onConversationStatusChanged?.(conversationId);
			return;
		}

		const existingSession = this.deps.harnessSessionManager.getActiveSession(conversationId);
		if (!existingSession || existingSession.harnessId !== targetHarnessId) {
			runtime.connectionState = 'connecting';
			runtime.lastErrorMessage = undefined;
			runtime.authMethods = undefined;
			this.postHarnessStateSyncIfActive(conversationId);
			this.deps.onConversationStatusChanged?.(conversationId);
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
					messageStore: runtime.messageStore,
					userMessageId: storedMessage.id,
				}
			);

			runtime.selectedHarnessId = targetHarnessId;
			runtime.previousHarnessId = undefined;
			this.lastSelectedHarnessId = targetHarnessId;
			runtime.connectionState = 'ready';
			runtime.lastErrorMessage = undefined;
			runtime.authMethods = undefined;
			this.harnessConnectionStatuses.set(targetHarnessId, { status: 'ready' });

			const updatedUserMsg = runtime.messageStore.getMessageById(storedMessage.id);
			if (updatedUserMsg?.sentPrompt && this.isConversationActive(conversationId)) {
				this.deps.postToWebview({
					type: 'messageUpdated',
					conversationId,
					switchGeneration: this.switchGeneration,
					message: cloneChatMessage(updatedUserMsg),
				});
			}

			if (messageId) {
				this.recordTurnMessageMapping(runtime, turnId, messageId);
				runtime.activeTurn = { messageId, turnId, harnessId: targetHarnessId };
				const placeholder = runtime.messageStore.getMessageById(messageId);
				if (this.isConversationActive(conversationId)) {
					this.deps.postToWebview({
						type: 'turnStarted',
						conversationId,
						switchGeneration: this.switchGeneration,
						deltaSeq: this.runtimeRegistry.nextDeltaSeq(conversationId, messageId),
						messageId,
						turnId,
						harnessId: targetHarnessId,
						message: placeholder,
					});
				}
			}

			this.postHarnessStateSyncIfActive(conversationId);
			this.deps.onConversationStatusChanged?.(conversationId);
		} catch (error) {
			const errMsg = error instanceof Error ? error.message : String(error);
			logger.error(LOG_SCOPES.SIDE_PANEL, 'Failed to dispatch prompt to agent harness', () => ({
				conversationId,
				harnessId: targetHarnessId,
				error: errMsg,
			}));

			if (isAuthErrorMessage(errMsg)) {
				runtime.connectionState = 'auth_required';
				runtime.lastErrorMessage = errMsg;
				runtime.authMethods = runtime.authMethods ?? [
					{
						id: 'terminal-login',
						name: `Sign in to ${this.getHarnessDisplayName(targetHarnessId)}`,
						description: 'Opens an integrated terminal to authenticate this CLI.',
					},
				];
			} else {
				runtime.connectionState = 'error';
				runtime.lastErrorMessage = errMsg;
			}

			this.recordErrorAssistantMessage(conversationId, targetHarnessId, errMsg);
			this.postHarnessStateSyncIfActive(conversationId);
			this.deps.onConversationStatusChanged?.(conversationId);
		}
	}

	/** Executes a parallel 2-harness Arena Mode comparison scoped to `requestedConversationId`. */
	private async handleRunArenaCompare(
		leftHarnessId: HarnessId,
		rightHarnessId: HarnessId,
		text: string,
		requestedConversationId?: string
	): Promise<void> {
		const trimmed = text.trim();
		if (!trimmed) {
			return;
		}
		const targetConversationId = await this.ensureConversationHydrated(requestedConversationId);
		const runtime = this.runtimeRegistry.getOrCreate(targetConversationId);
		const userMessage = runtime.messageStore.addMessage(trimmed);
		if (this.isConversationActive(targetConversationId)) {
			this.deps.postToWebview({
				type: 'messageAdded',
				conversationId: targetConversationId,
				switchGeneration: this.switchGeneration,
				message: userMessage,
			});
		}

		const result = await this.deps.harnessSessionManager.runArenaCompare({
			leftHarnessId,
			rightHarnessId,
			input: { text: trimmed },
		});

		for (const side of [result.left, result.right]) {
			const placeholder = runtime.messageStore.createAssistantPlaceholder({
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
				runtime.messageStore.appendMessageDelta(placeholder.id, 'thought', side.thoughts);
			}
			const headerLine = `[Arena ${side.side.toUpperCase()} · ${side.displayName} · ${(side.durationMs / 1000).toFixed(1)}s]\n\n`;
			runtime.messageStore.appendMessageDelta(
				placeholder.id,
				'text',
				headerLine + (side.text || '')
			);
			if (side.toolCalls.length > 0 || side.usage) {
				runtime.messageStore.updateMessageTurnState(placeholder.id, {
					...(side.toolCalls.length > 0 ? { toolCalls: side.toolCalls } : {}),
					...(side.usage ? { usage: side.usage } : {}),
				});
			}
			const finalized = runtime.messageStore.finalizeMessage(
				placeholder.id,
				side.status,
				side.errorMessage,
				{ durationMs: side.durationMs }
			);
			if (this.isConversationActive(targetConversationId)) {
				this.deps.postToWebview({
					type: 'messageAdded',
					conversationId: targetConversationId,
					switchGeneration: this.switchGeneration,
					message: finalized,
				});
			} else {
				runtime.unreadCompletion = true;
			}
		}
		this.deps.onConversationStatusChanged?.(targetConversationId);
	}

	/** Switches a conversation to a different agent harness and connects its session. */
	private async handleSelectHarness(
		harnessId: HarnessId,
		requestedConversationId?: string,
		forceCancelActiveTurn = false
	): Promise<void> {
		if (!harnessId) {
			return;
		}
		const conversationId = await this.ensureConversationHydrated(requestedConversationId);
		await this.runtimeRegistry.enqueueLifecycle(conversationId, async () => {
			const runtime = this.runtimeRegistry.getOrCreate(conversationId);
			const activeSession = this.deps.harnessSessionManager.getActiveSession(conversationId);
			const prevHarnessId = runtime.selectedHarnessId ?? activeSession?.harnessId;
			const prevModelId = activeSession?.sessionInfo.currentModelId ?? runtime.selectedModelId;
			const prevModelLabel =
				activeSession?.sessionInfo.models?.find((m) => m.id === prevModelId)?.label ??
				prevModelId;

			if (runtime.activeTurn) {
				if (!forceCancelActiveTurn) {
					runtime.queuedSwitch = { harnessId };
					this.postHarnessStateSyncIfActive(conversationId);
					return;
				}
				runtime.queuedSwitch = undefined;
				await this.cancelActiveTurnForImmediateSwitch(conversationId, runtime);
			}

			runtime.queuedSwitch = undefined;
			runtime.selectedHarnessId = harnessId;
			this.lastSelectedHarnessId = harnessId;
			runtime.connectionState = 'connecting';
			runtime.lastErrorMessage = undefined;
			runtime.authMethods = undefined;
			if (prevHarnessId && prevHarnessId !== harnessId) {
				runtime.lastContextWindow = undefined;
			}
			this.postHarnessStateSyncIfActive(conversationId);
			this.deps.onConversationStatusChanged?.(conversationId);

			try {
				const snapshot = await this.deps.harnessSessionManager.ensureSession(
					conversationId,
					harnessId
				);
				runtime.connectionState = 'ready';
				runtime.lastErrorMessage = undefined;
				runtime.authMethods = undefined;
				runtime.previousHarnessId = undefined;
				runtime.selectedModelId = snapshot.sessionInfo.currentModelId;
				runtime.selectedModeId = snapshot.sessionInfo.currentModeId;
				runtime.selectedEffortId = snapshot.sessionInfo.currentEffortId;
				this.harnessConnectionStatuses.set(harnessId, { status: 'ready' });

				if (prevHarnessId && prevHarnessId !== harnessId) {
					const toModelId = snapshot.sessionInfo.currentModelId;
					const toModelLabel =
						snapshot.sessionInfo.models?.find((m) => m.id === toModelId)?.label ??
						toModelId;
					this.emitOrCollapseSwitchDivider(conversationId, runtime, {
						kind: 'harness_switch',
						fromHarnessId: prevHarnessId,
						fromHarnessLabel: this.getHarnessDisplayName(prevHarnessId),
						fromModelId: prevModelId,
						fromModelLabel: prevModelLabel,
						toHarnessId: harnessId,
						toHarnessLabel: this.getHarnessDisplayName(harnessId),
						toModelId,
						toModelLabel,
					});
				}
			} catch (error) {
				const errMsg = error instanceof Error ? error.message : String(error);
				logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to connect selected agent harness', () => ({
					conversationId,
					harnessId,
					error: errMsg,
				}));

				// Workspace Trust or approval decline rolls back cleanly without polluting the thread.
				if (/\b(declined|not trusted|approval)\b/i.test(errMsg) && prevHarnessId) {
					runtime.selectedHarnessId = prevHarnessId;
					runtime.connectionState = this.deps.harnessSessionManager.getActiveSession(
						conversationId
					)
						? 'ready'
						: 'disconnected';
					runtime.lastErrorMessage = errMsg;
					this.postHarnessStateSyncIfActive(conversationId);
					this.deps.onConversationStatusChanged?.(conversationId);
					return;
				}

				if (prevHarnessId && prevHarnessId !== harnessId) {
					runtime.previousHarnessId = prevHarnessId;
				}

				if (isAuthErrorMessage(errMsg)) {
					runtime.connectionState = 'auth_required';
					this.harnessConnectionStatuses.set(harnessId, {
						status: 'auth_required',
						error: errMsg,
					});
					runtime.authMethods = [
						{
							id: 'terminal-login',
							name: `Sign in to ${this.getHarnessDisplayName(harnessId)}`,
							description: 'Opens an integrated terminal to authenticate this CLI.',
						},
					];
				} else {
					runtime.connectionState = 'error';
					this.harnessConnectionStatuses.set(harnessId, {
						status: 'error',
						error: errMsg,
					});
				}
				runtime.lastErrorMessage = errMsg;
			}

			this.postHarnessStateSyncIfActive(conversationId);
			this.deps.onConversationStatusChanged?.(conversationId);
		});
	}

	/** Cancels a queued mid-turn harness or model switch without interrupting the active turn. */
	private async handleCancelQueuedSwitch(requestedConversationId?: string): Promise<void> {
		const conversationId = requestedConversationId ?? this.activeConversationId;
		if (!conversationId) {
			return;
		}
		const runtime = this.runtimeRegistry.get(conversationId);
		if (!runtime || !runtime.queuedSwitch) {
			return;
		}
		runtime.queuedSwitch = undefined;
		this.postHarnessStateSyncIfActive(conversationId);
	}

	/** Reverts a failed or unauthenticated mid-conversation harness switch back to the previous harness. */
	private async handleRevertFailedHarnessSwitch(requestedConversationId?: string): Promise<void> {
		const conversationId = requestedConversationId ?? this.activeConversationId;
		if (!conversationId) {
			return;
		}
		const runtime = this.runtimeRegistry.get(conversationId);
		const prevHarnessId = runtime?.previousHarnessId;
		if (!runtime || !prevHarnessId) {
			return;
		}
		runtime.previousHarnessId = undefined;
		runtime.lastErrorMessage = undefined;
		runtime.authMethods = undefined;
		await this.handleSelectHarness(prevHarnessId, conversationId);
	}

	/**
	 * Tests connectivity for a specific harness so it transitions to `ready` (or reports
	 * `auth_required` / `error`).
	 */
	private async handleTestHarnessConnection(harnessId: HarnessId): Promise<void> {
		if (!harnessId) {
			return;
		}
		if (this.harnessConnectionStatuses.get(harnessId)?.status === 'testing') {
			return;
		}

		this.harnessConnectionStatuses.set(harnessId, { status: 'testing' });
		const activeId = await this.ensureActiveConversationId();
		const activeRuntime = this.runtimeRegistry.getOrCreate(activeId);
		const targetHarnessId = this.resolveTargetHarnessId(activeId);
		const isTestingActiveHarness = harnessId === targetHarnessId && !activeRuntime.activeTurn;
		if (isTestingActiveHarness) {
			activeRuntime.connectionState = 'connecting';
			activeRuntime.lastErrorMessage = undefined;
			activeRuntime.authMethods = undefined;
		}
		this.postHarnessStateSyncIfActive(activeId);

		try {
			if (isTestingActiveHarness) {
				await this.deps.harnessSessionManager.ensureSession(activeId, harnessId);
				activeRuntime.selectedHarnessId = harnessId;
				this.lastSelectedHarnessId = harnessId;
				activeRuntime.connectionState = 'ready';
				activeRuntime.lastErrorMessage = undefined;
				activeRuntime.authMethods = undefined;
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
					activeRuntime.connectionState = 'auth_required';
					activeRuntime.authMethods = [
						{
							id: 'terminal-login',
							name: `Sign in to ${this.getHarnessDisplayName(harnessId)}`,
							description: 'Opens an integrated terminal to authenticate this CLI.',
						},
					];
				} else {
					activeRuntime.connectionState = 'error';
				}
				activeRuntime.lastErrorMessage = errMsg;
			}
		}

		this.postHarnessStateSyncIfActive(activeId);
		this.deps.onConversationStatusChanged?.(activeId);
	}

	/** Re-runs CLI discovery across all configured harnesses and pushes the refreshed state. */
	private async handleRefreshHarnesses(): Promise<void> {
		if (this.isRefreshingHarnesses) {
			return;
		}
		this.isRefreshingHarnesses = true;
		if (this.activeConversationId) {
			this.postHarnessStateSync(this.activeConversationId);
		}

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
			if (this.activeConversationId) {
				this.postHarnessStateSync(this.activeConversationId);
			}
		}
	}

	/** Updates a dynamic session option (`model`, `mode`, `effort`) on the target conversation's harness. */
	private async handleSetHarnessOption(
		key: 'model' | 'mode' | 'effort' | string,
		value: string | boolean,
		requestedConversationId?: string,
		forceCancelActiveTurn = false
	): Promise<void> {
		const conversationId = await this.ensureConversationHydrated(requestedConversationId);
		await this.runtimeRegistry.enqueueLifecycle(conversationId, async () => {
			const runtime = this.runtimeRegistry.getOrCreate(conversationId);
			const targetHarnessId = this.resolveTargetHarnessId(conversationId);
			if (!targetHarnessId) {
				return;
			}

			if (runtime.activeTurn && key === 'model' && typeof value === 'string') {
				if (!forceCancelActiveTurn) {
					runtime.queuedSwitch = {
						...(runtime.queuedSwitch ?? {}),
						modelId: value,
					};
					this.postHarnessStateSyncIfActive(conversationId);
					return;
				}
				runtime.queuedSwitch = undefined;
				await this.cancelActiveTurnForImmediateSwitch(conversationId, runtime);
			}

			const prevSession = this.deps.harnessSessionManager.getActiveSession(conversationId);
			const prevModelId = prevSession?.sessionInfo.currentModelId ?? runtime.selectedModelId;
			const prevModelLabel =
				prevSession?.sessionInfo.models?.find((m) => m.id === prevModelId)?.label ??
				prevModelId;

			try {
				let session = prevSession;
				if (!session) {
					runtime.connectionState = 'connecting';
					this.postHarnessStateSyncIfActive(conversationId);
					session = await this.deps.harnessSessionManager.ensureSession(
						conversationId,
						targetHarnessId
					);
					runtime.connectionState = 'ready';
				}
				await this.deps.harnessSessionManager.setSessionOption(conversationId, key, value);
				if (typeof value === 'string') {
					if (key === 'model') {
						runtime.selectedModelId = value;
						void this.deps.conversationStore.updateThreadMetadata(conversationId, {
							lastModelId: value,
						});
						if (value !== prevModelId) {
							const updatedSession =
								this.deps.harnessSessionManager.getActiveSession(conversationId) ??
								session;
							const toModelLabel =
								updatedSession?.sessionInfo.models?.find((m) => m.id === value)
									?.label ?? value;
							this.emitOrCollapseSwitchDivider(conversationId, runtime, {
								kind: 'model_switch',
								fromHarnessId: targetHarnessId,
								fromHarnessLabel: this.getHarnessDisplayName(targetHarnessId),
								fromModelId: prevModelId,
								fromModelLabel: prevModelLabel,
								toHarnessId: targetHarnessId,
								toHarnessLabel: this.getHarnessDisplayName(targetHarnessId),
								toModelId: value,
								toModelLabel,
							});
						}
					} else if (key === 'mode') {
						runtime.selectedModeId = value;
						void this.deps.conversationStore.updateThreadMetadata(conversationId, {
							lastModeId: value,
						});
					} else if (key === 'effort') {
						runtime.selectedEffortId = value;
						void this.deps.conversationStore.updateThreadMetadata(conversationId, {
							lastEffortId: value,
						});
					}
				}
			} catch (error) {
				const errMsg = error instanceof Error ? error.message : String(error);
				logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to update harness session option', () => ({
					conversationId,
					key,
					value,
					error: errMsg,
				}));
				runtime.lastErrorMessage = errMsg;
			}

			this.postHarnessStateSyncIfActive(conversationId);
			this.deps.onConversationStatusChanged?.(conversationId);
		});
	}

	/** Cancels the active in-flight turn for the target conversation. */
	private async handleCancelActiveTurn(requestedConversationId?: string): Promise<void> {
		const conversationId = requestedConversationId ?? this.activeConversationId;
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

	/** Resolves a pending cooperative tool approval request scoped to its owning conversation. */
	private async handleResolveToolApproval(
		message: Extract<WebviewToExtensionMessage, { type: 'resolveToolApproval' }>
	): Promise<void> {
		const targetConversationId =
			message.conversationId ??
			this.runtimeRegistry.findConversationByApprovalRequestId(message.requestId) ??
			this.activeConversationId;
		if (!targetConversationId) {
			return;
		}
		const runtime = this.runtimeRegistry.get(targetConversationId);
		runtime?.pendingApprovals.delete(message.requestId);
		this.deps.onConversationStatusChanged?.(targetConversationId);

		const resolution: ApprovalResolution = {
			kind: 'approval',
			decision: message.decision,
			feedback: message.feedback,
			updatedInput: message.updatedInput,
		};
		await this.deps.harnessSessionManager.resolveInteraction(
			targetConversationId,
			message.requestId,
			resolution
		);
	}

	/** Resolves a pending structured agent question card scoped to its owning conversation. */
	private async handleResolveAgentQuestion(
		message: Extract<WebviewToExtensionMessage, { type: 'resolveAgentQuestion' }>
	): Promise<void> {
		const targetConversationId =
			message.conversationId ??
			this.runtimeRegistry.findConversationByQuestionRequestId(message.requestId) ??
			this.activeConversationId;
		if (!targetConversationId) {
			return;
		}
		const runtime = this.runtimeRegistry.get(targetConversationId);
		runtime?.pendingQuestions.delete(message.requestId);
		this.deps.onConversationStatusChanged?.(targetConversationId);

		const resolution: UserQuestionResolution = {
			kind: 'question',
			answers: message.answers,
		};
		await this.deps.harnessSessionManager.resolveInteraction(
			targetConversationId,
			message.requestId,
			resolution
		);
	}

	/** Opens a native VS Code side-by-side diff editor for a proposed or applied tool diff. */
	private async handleOpenDiffPreview(
		toolCallId: string,
		requestedConversationId?: string
	): Promise<void> {
		const targetConversationId = requestedConversationId ?? this.activeConversationId;
		const runtime = targetConversationId
			? this.runtimeRegistry.get(targetConversationId)
			: undefined;
		let diff = runtime?.diffsByToolCallId.get(toolCallId);
		if (!diff && runtime) {
			for (const msg of runtime.messageStore.getMessages()) {
				const found = msg.toolCalls?.find((call) => call.toolCallId === toolCallId)?.diff;
				if (found) {
					diff = found;
					runtime.diffsByToolCallId.set(toolCallId, found);
					break;
				}
			}
		}
		if (!diff) {
			// Fallback scan across other cached runtimes in case user clicked from a stale reference.
			for (const rt of this.runtimeRegistry.listAll()) {
				const cached = rt.diffsByToolCallId.get(toolCallId);
				if (cached) {
					diff = cached;
					break;
				}
			}
		}
		if (!diff) {
			vscode.window.showInformationMessage('No diff preview is available for this tool call.');
			return;
		}

		const baseName = path.basename(diff.filePath || 'file');
		const encodedConv = encodeURIComponent(targetConversationId ?? 'default');
		const encodedId = encodeURIComponent(toolCallId);
		const leftUri = vscode.Uri.parse(
			`${ZOLARI_DIFF_SCHEME}:/before/${encodedConv}/${encodedId}/${baseName}`
		);
		const rightUri = vscode.Uri.parse(
			`${ZOLARI_DIFF_SCHEME}:/after/${encodedConv}/${encodedId}/${baseName}`
		);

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
	 * Opens a native VS Code Save dialog and writes a completed assistant response
	 * or dispatched user harness prompt as a UTF-8 `.txt` file.
	 */
	private async handleDownloadHarnessResponse(
		message: Extract<WebviewToExtensionMessage, { type: 'downloadHarnessResponse' }>
	): Promise<void> {
		const targetConversationId = message.conversationId ?? this.activeConversationId;
		const runtime = targetConversationId
			? this.runtimeRegistry.get(targetConversationId)
			: undefined;
		const stored = runtime?.messageStore.getMessageById(message.messageId);
		const isPrompt = message.contentKind === 'prompt' || stored?.role === 'user';
		const kindLabel = isPrompt ? 'prompt' : 'response';
		const content = await this.resolveRawMessageContent(stored, isPrompt, message.fallbackText);
		if (!content) {
			vscode.window.showInformationMessage(
				`No harness ${kindLabel} content is available to save.`
			);
			return;
		}

		const harnessSlug = this.sanitizeFilenameSegment(
			stored?.harnessId ?? message.harnessId ?? 'harness'
		);
		const stamp = this.formatFilenameTimestamp(stored?.completedAt ?? stored?.timestamp ?? Date.now());
		const fileName = `zolari-${harnessSlug}-${kindLabel}-${stamp}.txt`;

		const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri;
		const defaultUri = workspaceRoot
			? vscode.Uri.joinPath(workspaceRoot, fileName)
			: vscode.Uri.file(fileName);

		try {
			const targetUri = await vscode.window.showSaveDialog({
				defaultUri,
				saveLabel: isPrompt ? 'Save Prompt' : 'Save Response',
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
				`Saved harness ${kindLabel} to ${savedName}.`,
				'Open File'
			);
			if (action === 'Open File') {
				const doc = await vscode.workspace.openTextDocument(targetUri);
				await vscode.window.showTextDocument(doc, { preview: false });
			}
		} catch (error) {
			const errMsg = error instanceof Error ? error.message : String(error);
			logger.warn(LOG_SCOPES.SIDE_PANEL, `Failed to save harness ${kindLabel} file`, () => ({
				messageId: message.messageId,
				error: errMsg,
			}));
			vscode.window.showErrorMessage(`Failed to save harness ${kindLabel}: ${errMsg}`);
		}
	}

	/**
	 * Opens a completed assistant response or dispatched user harness prompt in an
	 * untitled VS Code editor tab.
	 */
	private async handleOpenHarnessResponseInEditor(
		message: Extract<WebviewToExtensionMessage, { type: 'openHarnessResponseInEditor' }>
	): Promise<void> {
		const targetConversationId = message.conversationId ?? this.activeConversationId;
		const runtime = targetConversationId
			? this.runtimeRegistry.get(targetConversationId)
			: undefined;
		const stored = runtime?.messageStore.getMessageById(message.messageId);
		const isPrompt = message.contentKind === 'prompt' || stored?.role === 'user';
		const kindLabel = isPrompt ? 'prompt' : 'response';
		const content = await this.resolveRawMessageContent(stored, isPrompt, message.fallbackText);
		if (!content) {
			vscode.window.showInformationMessage(
				`No harness ${kindLabel} content is available to open.`
			);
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
			logger.warn(LOG_SCOPES.SIDE_PANEL, `Failed to open harness ${kindLabel} in editor`, () => ({
				messageId: message.messageId,
				error: errMsg,
			}));
		}
	}

	/**
	 * Resolves the unmodified raw text for either a dispatched user harness prompt
	 * (preferring stored `sentPrompt` or reconstructing the XML context envelope)
	 * or a completed assistant response.
	 */
	private async resolveRawMessageContent(
		stored: ChatMessage | undefined,
		isPrompt: boolean,
		fallbackText?: string
	): Promise<string> {
		if (isPrompt) {
			if (stored?.sentPrompt) {
				return stored.sentPrompt;
			}
			if (stored && stored.attachedContext && stored.attachedContext.length > 0) {
				try {
					return await translateToXmlEnvelope({
						text: stored.text,
						attachedContext: stored.attachedContext,
						inlineMentions: stored.inlineMentions,
						selectedOptions: stored.selectedOptions,
					});
				} catch {
					// Fall through to raw text if context reconstruction fails
				}
			}
			return stored?.text || fallbackText || '';
		}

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

	/**
	 * Routes `conversationId`-tagged normalized harness events into the owning
	 * {@link ConversationRuntime}, suppressing DOM-mutating webview posts when the
	 * event belongs to a background thread.
	 */
	private handleHarnessEvent({ conversationId, event }: ConversationHarnessEvent): void {
		const runtime = this.runtimeRegistry.get(conversationId);
		if (!runtime) {
			return;
		}
		const isActive = this.isConversationActive(conversationId);
		const prevStatus = this.runtimeRegistry.getActivityStatus(conversationId);
		let forceStatusNotify = false;

		switch (event.type) {
			case 'session.ready': {
				runtime.connectionState = 'ready';
				runtime.lastErrorMessage = undefined;
				runtime.authMethods = undefined;
				if (event.session.currentModelId) {
					runtime.selectedModelId = event.session.currentModelId;
				}
				if (event.session.currentModeId) {
					runtime.selectedModeId = event.session.currentModeId;
				}
				if (event.session.currentEffortId) {
					runtime.selectedEffortId = event.session.currentEffortId;
				}
				this.harnessConnectionStatuses.set(event.harnessId, { status: 'ready' });
				if (isActive && runtime.activeTurn?.messageId) {
					const activeMsg = runtime.messageStore.getMessageById(
						runtime.activeTurn.messageId
					);
					if (activeMsg) {
						this.deps.postToWebview({
							type: 'messageUpdated',
							conversationId,
							switchGeneration: this.switchGeneration,
							message: activeMsg,
						});
					}
				}
				if (isActive) {
					this.postHarnessStateSync(conversationId);
				}
				forceStatusNotify = true;
				break;
			}
			case 'history.transferred': {
				const msgs = runtime.messageStore.getMessages();
				let targetDivider: ChatMessage | undefined;
				for (let i = msgs.length - 1; i >= Math.max(0, msgs.length - 4); i -= 1) {
					const candidate = msgs[i];
					if (
						candidate?.role === 'system' &&
						(candidate.systemEvent?.kind === 'harness_switch' ||
							candidate.systemEvent?.kind === 'model_switch')
					) {
						targetDivider = candidate;
						break;
					}
				}
				if (targetDivider && targetDivider.systemEvent) {
					targetDivider.systemEvent = {
						...targetDivider.systemEvent,
						syncedTurnCount: event.turnCount,
						compactionTier: event.compactionTierIndex,
					};
					targetDivider.text = this.formatSwitchDividerText(targetDivider.systemEvent);
					void this.persistMessageAsync(conversationId, cloneChatMessage(targetDivider));
					if (isActive) {
						this.deps.postToWebview({
							type: 'messageUpdated',
							conversationId,
							switchGeneration: this.switchGeneration,
							message: cloneChatMessage(targetDivider),
						});
					}
				} else if (event.compactionTierIndex > 0) {
					const compactionEvent: NonNullable<ChatMessage['systemEvent']> = {
						kind: 'history_compacted',
						toHarnessId: event.harnessId,
						toHarnessLabel: this.getHarnessDisplayName(event.harnessId),
						syncedTurnCount: event.turnCount,
						compactionTier: event.compactionTierIndex,
					};
					const added = runtime.messageStore.addSystemMessage(
						this.formatSwitchDividerText(compactionEvent),
						compactionEvent
					);
					if (isActive) {
						this.deps.postToWebview({
							type: 'messageAdded',
							conversationId,
							switchGeneration: this.switchGeneration,
							message: added,
						});
					}
				}
				break;
			}
			case 'assistant.text.delta': {
				const messageId = this.resolveMessageIdForTurn(runtime, event.turnId);
				if (messageId) {
					const deltaSeq = this.runtimeRegistry.nextDeltaSeq(conversationId, messageId);
					if (isActive) {
						this.deps.postToWebview({
							type: 'assistantTextDelta',
							conversationId,
							switchGeneration: this.switchGeneration,
							deltaSeq,
							messageId,
							delta: event.delta,
						});
					}
				}
				break;
			}
			case 'assistant.thought.delta': {
				const messageId = this.resolveMessageIdForTurn(runtime, event.turnId);
				if (messageId) {
					const deltaSeq = this.runtimeRegistry.nextDeltaSeq(conversationId, messageId);
					if (isActive) {
						this.deps.postToWebview({
							type: 'assistantThoughtDelta',
							conversationId,
							switchGeneration: this.switchGeneration,
							deltaSeq,
							messageId,
							delta: event.delta,
						});
					}
				}
				break;
			}
			case 'plan.updated': {
				const messageId = this.resolveMessageIdForTurn(runtime, event.turnId);
				if (messageId) {
					const deltaSeq = this.runtimeRegistry.nextDeltaSeq(conversationId, messageId);
					if (isActive) {
						this.deps.postToWebview({
							type: 'turnPlanUpdated',
							conversationId,
							switchGeneration: this.switchGeneration,
							deltaSeq,
							messageId,
							steps: event.steps,
						});
					}
				}
				break;
			}
			case 'tool.started': {
				const messageId = this.resolveMessageIdForTurn(runtime, event.turnId);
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
				runtime.toolCallsById.set(event.toolCallId, viewModel);
				if (messageId) {
					const deltaSeq = this.runtimeRegistry.nextDeltaSeq(conversationId, messageId);
					if (isActive) {
						this.deps.postToWebview({
							type: 'toolCallUpdated',
							conversationId,
							switchGeneration: this.switchGeneration,
							deltaSeq,
							messageId,
							toolCall: viewModel,
						});
					}
					if (extractedLocations.length > 0) {
						void this.verifyAndPatchToolLocations(
							conversationId,
							messageId,
							event.toolCallId,
							extractedLocations
						);
					}
				}
				break;
			}
			case 'tool.updated': {
				const messageId = this.resolveMessageIdForTurn(runtime, event.turnId);
				const existing = runtime.toolCallsById.get(event.toolCallId);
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
				runtime.toolCallsById.set(event.toolCallId, updated);
				if (messageId) {
					const deltaSeq = this.runtimeRegistry.nextDeltaSeq(conversationId, messageId);
					if (isActive) {
						this.deps.postToWebview({
							type: 'toolCallUpdated',
							conversationId,
							switchGeneration: this.switchGeneration,
							deltaSeq,
							messageId,
							toolCall: updated,
						});
					}
					if (freshLocations.length > 0) {
						void this.verifyAndPatchToolLocations(
							conversationId,
							messageId,
							event.toolCallId,
							freshLocations
						);
					}
				}
				break;
			}
			case 'tool.completed': {
				const messageId = this.resolveMessageIdForTurn(runtime, event.turnId);
				const existing = runtime.toolCallsById.get(event.toolCallId);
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
				runtime.toolCallsById.set(event.toolCallId, completed);
				if (messageId) {
					const deltaSeq = this.runtimeRegistry.nextDeltaSeq(conversationId, messageId);
					if (isActive) {
						this.deps.postToWebview({
							type: 'toolCallUpdated',
							conversationId,
							switchGeneration: this.switchGeneration,
							deltaSeq,
							messageId,
							toolCall: completed,
						});
					}
					if (freshLocations.length > 0) {
						void this.verifyAndPatchToolLocations(
							conversationId,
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
				runtime.diffsByToolCallId.set(event.toolCallId, event.diff);
				const messageId = this.resolveMessageIdForTurn(runtime, event.turnId);
				const existing = runtime.toolCallsById.get(event.toolCallId);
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
				runtime.toolCallsById.set(event.toolCallId, updated);
				if (messageId) {
					const deltaSeq = this.runtimeRegistry.nextDeltaSeq(conversationId, messageId);
					if (isActive) {
						this.deps.postToWebview({
							type: 'toolCallUpdated',
							conversationId,
							switchGeneration: this.switchGeneration,
							deltaSeq,
							messageId,
							toolCall: updated,
						});
					}
				}
				break;
			}
			case 'interaction.approval_requested': {
				const messageId =
					this.resolveMessageIdForTurn(runtime, event.turnId) ?? runtime.activeTurn?.messageId;
				if (messageId) {
					const request: ToolApprovalViewModel = {
						requestId: event.requestId,
						kind: event.kind,
						title: event.title,
						details: event.details,
						options: event.options,
						canModifyInput: event.canModifyInput,
					};
					runtime.pendingApprovals.set(event.requestId, { messageId, request });
					if (isActive) {
						this.deps.postToWebview({
							type: 'toolApprovalRequested',
							conversationId,
							switchGeneration: this.switchGeneration,
							messageId,
							request,
						});
					}
					forceStatusNotify = true;
				}
				break;
			}
			case 'interaction.question_requested': {
				const messageId =
					this.resolveMessageIdForTurn(runtime, event.turnId) ?? runtime.activeTurn?.messageId;
				if (messageId) {
					const request: AgentQuestionViewModel = {
						requestId: event.requestId,
						questions: event.questions,
					};
					runtime.pendingQuestions.set(event.requestId, { messageId, request });
					if (isActive) {
						this.deps.postToWebview({
							type: 'agentQuestionRequested',
							conversationId,
							switchGeneration: this.switchGeneration,
							messageId,
							request,
						});
					}
					forceStatusNotify = true;
				}
				break;
			}
			case 'usage.updated': {
				if (event.usage.contextWindow) {
					runtime.lastContextWindow = event.usage.contextWindow;
					void this.deps.conversationStore.updateThreadMetadata(conversationId, {
						lastContextWindow: event.usage.contextWindow,
					});
				}
				const messageId =
					(event.turnId ? this.resolveMessageIdForTurn(runtime, event.turnId) : undefined) ??
					runtime.activeTurn?.messageId ??
					runtime.lastCompletedTurnMessageId;
				const turnUsage = event.usage.turnUsage ?? event.usage.cumulativeUsage;
				if (messageId && (turnUsage || event.usage.costUsd !== undefined)) {
					runtime.messageStore.mergeMessageUsage(messageId, {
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
				if (isActive && (turnUsage || event.usage.contextWindow)) {
					this.deps.postToWebview({
						type: 'turnUsageUpdated',
						conversationId,
						switchGeneration: this.switchGeneration,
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
				const messageId = this.resolveMessageIdForTurn(runtime, event.turnId);
				const finalMessage = messageId
					? runtime.messageStore.getMessageById(messageId)
					: undefined;
				const mappedStatus =
					event.status === 'success'
						? 'completed'
						: event.status === 'cancelled'
							? 'cancelled'
							: 'error';

				if (runtime.activeTurn?.turnId === event.turnId) {
					runtime.activeTurn = undefined;
				}
				if (messageId) {
					runtime.lastCompletedTurnMessageId = messageId;
					const deltaSeq = this.runtimeRegistry.nextDeltaSeq(conversationId, messageId);
					if (isActive) {
						this.deps.postToWebview({
							type: 'turnCompleted',
							conversationId,
							switchGeneration: this.switchGeneration,
							deltaSeq,
							messageId,
							turnId: event.turnId,
							status: mappedStatus,
							finalMessage,
							errorMessage: event.error,
						});
					} else {
						runtime.unreadCompletion = true;
					}
				}
				if (isActive) {
					this.postHarnessStateSync(conversationId);
				}
				if (runtime.queuedSwitch) {
					const queued = runtime.queuedSwitch;
					runtime.queuedSwitch = undefined;
					if (queued.harnessId) {
						void this.handleSelectHarness(queued.harnessId, conversationId);
					} else if (queued.modelId) {
						void this.handleSetHarnessOption('model', queued.modelId, conversationId);
					}
				}
				forceStatusNotify = true;
				break;
			}
			case 'harness.auth_required': {
				runtime.connectionState = 'auth_required';
				runtime.authMethods = event.authMethods;
				runtime.lastErrorMessage =
					event.message ??
					`${this.getHarnessDisplayName(event.harnessId)} requires authentication before sending prompts.`;
				this.harnessConnectionStatuses.set(event.harnessId, {
					status: 'auth_required',
					error: runtime.lastErrorMessage,
				});
				if (isActive) {
					this.postHarnessStateSync(conversationId);
				}
				forceStatusNotify = true;
				break;
			}
			case 'harness.error': {
				runtime.lastErrorMessage = event.message;
				if (event.fatal) {
					const authRequired = isAuthErrorMessage(event.message);
					runtime.connectionState = authRequired ? 'auth_required' : 'error';
					this.harnessConnectionStatuses.set(event.harnessId, {
						status: authRequired ? 'auth_required' : 'error',
						error: event.message,
					});
				}
				if (isActive) {
					this.postHarnessStateSync(conversationId);
				}
				forceStatusNotify = true;
				break;
			}
			default:
				break;
		}

		const nextStatus = this.runtimeRegistry.getActivityStatus(conversationId);
		if (forceStatusNotify || nextStatus !== prevStatus) {
			this.deps.onConversationStatusChanged?.(conversationId);
		}
	}

	/** Single-flight hydration of the initial active conversation thread into `ConversationRuntimeRegistry`. */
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
		this.runtimeRegistry.setActiveConversationId(thread.id);
		const runtime = this.runtimeRegistry.hydrateMessagesIfNeeded(thread.id, thread);
		if (runtime.selectedHarnessId) {
			this.lastSelectedHarnessId = runtime.selectedHarnessId;
		}
		this.rehydrateDiffCacheFromMessages(runtime, runtime.messageStore.getMessages());
	}

	/** Ensures an active conversation thread exists and returns its ID. */
	public async ensureActiveConversationId(): Promise<string> {
		await this.hydrateConversationIfNeeded();
		if (this.activeConversationId) {
			return this.activeConversationId;
		}
		const thread = await this.deps.conversationStore.getOrCreateActiveThread();
		this.activeConversationId = thread.id;
		this.runtimeRegistry.setActiveConversationId(thread.id);
		this.runtimeRegistry.hydrateMessagesIfNeeded(thread.id, thread);
		return thread.id;
	}

	/** Returns `true` when `conversationId` is the currently displayed active thread. */
	private isConversationActive(conversationId: string): boolean {
		return this.activeConversationId === conversationId;
	}

	/** Resolves the target harness ID for `conversationId` from explicit selection, session, or discovery. */
	private resolveTargetHarnessId(conversationId: string): HarnessId | undefined {
		const runtime = this.runtimeRegistry.get(conversationId);
		if (runtime?.selectedHarnessId) {
			return runtime.selectedHarnessId;
		}
		const activeSession = this.deps.harnessSessionManager.getActiveSession(conversationId);
		if (activeSession) {
			return activeSession.harnessId;
		}
		const threadMeta = this.deps.conversationStore.getThreadMetadata(conversationId);
		if (threadMeta?.harnessId) {
			return threadMeta.harnessId as HarnessId;
		}
		if (this.lastSelectedHarnessId) {
			return this.lastSelectedHarnessId;
		}
		const probes = this.deps.harnessRegistry.getCachedProbes();
		const firstAvailable = probes.find((probe) => probe.status === 'available');
		if (firstAvailable) {
			return firstAvailable.id;
		}
		return this.deps.harnessRegistry.getConfigs().find((cfg) => cfg.enabled)?.id;
	}

	/** Cancels pending approvals/questions and stops an active turn before an immediate switch. */
	private async cancelActiveTurnForImmediateSwitch(
		conversationId: string,
		runtime: ConversationRuntime
	): Promise<void> {
		for (const requestId of [...runtime.pendingApprovals.keys()]) {
			runtime.pendingApprovals.delete(requestId);
			await this.deps.harnessSessionManager
				.resolveInteraction(conversationId, requestId, {
					kind: 'approval',
					decision: 'cancel_turn',
				})
				.catch(() => undefined);
		}
		for (const requestId of [...runtime.pendingQuestions.keys()]) {
			runtime.pendingQuestions.delete(requestId);
			await this.deps.harnessSessionManager
				.resolveInteraction(conversationId, requestId, {
					kind: 'question',
					answers: {},
				})
				.catch(() => undefined);
		}
		await this.deps.harnessSessionManager.cancelActiveTurn(conversationId).catch(() => undefined);
		const deadline = Date.now() + 1_200;
		while (runtime.activeTurn && Date.now() < deadline) {
			await new Promise<void>((resolve) => setTimeout(resolve, 60));
		}
		if (runtime.activeTurn) {
			runtime.activeTurn = undefined;
		}
	}

	/**
	 * Emits, collapses, or removes a trailing `role: 'system'` switch divider.
	 * Never emits on an empty conversation, collapses rapid consecutive switches in place,
	 * and removes the trailing divider if switching `A -> B -> A` returns to the last
	 * assistant turn's exact `(harnessId, modelId)` before sending.
	 */
	private emitOrCollapseSwitchDivider(
		conversationId: string,
		runtime: ConversationRuntime,
		systemEvent: NonNullable<ChatMessage['systemEvent']>
	): void {
		const messages = runtime.messageStore.getMessages();
		const substantive = messages.filter(isSubstantiveMessage);
		if (substantive.length === 0) {
			return;
		}

		const lastAssistant = [...substantive].reverse().find((msg) => msg.role === 'assistant');
		if (
			lastAssistant &&
			lastAssistant.harnessId === systemEvent.toHarnessId &&
			(!systemEvent.toModelId || lastAssistant.modelId === systemEvent.toModelId)
		) {
			const removed = runtime.messageStore.removeTrailingSystemEvent();
			if (removed) {
				void this.deps.conversationStore.removeMessage(conversationId, removed.id);
				if (this.isConversationActive(conversationId)) {
					this.deps.postToWebview({
						type: 'messageRemoved',
						conversationId,
						switchGeneration: this.switchGeneration,
						messageId: removed.id,
					});
				}
			}
			return;
		}

		const text = this.formatSwitchDividerText(systemEvent);
		const { message, replaced } = runtime.messageStore.replaceTrailingSystemEvent(
			text,
			systemEvent
		);
		if (this.isConversationActive(conversationId)) {
			this.deps.postToWebview({
				type: replaced ? 'messageUpdated' : 'messageAdded',
				conversationId,
				switchGeneration: this.switchGeneration,
				message: cloneChatMessage(message),
			});
		}
	}

	/** Formats human-readable summary text for a `role: 'system'` switch or compaction divider. */
	private formatSwitchDividerText(systemEvent: NonNullable<ChatMessage['systemEvent']>): string {
		const targetHarness = systemEvent.toHarnessLabel ?? systemEvent.toHarnessId ?? 'agent';
		const targetModel = systemEvent.toModelLabel ?? systemEvent.toModelId;
		const target = targetModel ? `${targetHarness} · ${targetModel}` : targetHarness;
		const syncSuffix =
			systemEvent.syncedTurnCount && systemEvent.syncedTurnCount > 0
				? ` (${systemEvent.syncedTurnCount} ${systemEvent.syncedTurnCount === 1 ? 'message' : 'messages'} synced)`
				: '';
		if (systemEvent.kind === 'history_compacted') {
			return `History compacted for ${target}${syncSuffix}`;
		}
		return `Switched to ${target}${syncSuffix}`;
	}

	/** Resolves a human-friendly display name for a harness ID. */
	private getHarnessDisplayName(harnessId: HarnessId): string {
		return this.deps.harnessRegistry.getConfig(harnessId)?.displayName ?? harnessId;
	}

	/** Resolves the `MessageStore` message ID corresponding to an active or recent turn ID. */
	private resolveMessageIdForTurn(
		runtime: ConversationRuntime,
		turnId: string
	): string | undefined {
		return (
			runtime.turnToMessageId.get(turnId) ??
			(runtime.activeTurn?.turnId === turnId ? runtime.activeTurn.messageId : undefined)
		);
	}

	/** Records a finalized error assistant bubble so connection or auth failures appear in-thread. */
	private recordErrorAssistantMessage(
		conversationId: string,
		harnessId: HarnessId,
		errorMessage: string
	): void {
		const runtime = this.runtimeRegistry.getOrCreate(conversationId);
		const placeholder = runtime.messageStore.createAssistantPlaceholder({
			harnessId,
			turnId: `error-${Date.now()}`,
		});
		const finalized = runtime.messageStore.finalizeMessage(
			placeholder.id,
			'error',
			errorMessage
		);
		if (this.isConversationActive(conversationId)) {
			this.deps.postToWebview({
				type: 'messageAdded',
				conversationId,
				switchGeneration: this.switchGeneration,
				message: finalized,
			});
		}
	}

	/** Posts `syncHarnessState` only when `conversationId` is the currently active thread. */
	private postHarnessStateSyncIfActive(conversationId: string): void {
		if (this.isConversationActive(conversationId)) {
			this.postHarnessStateSync(conversationId);
		}
	}

	/** Builds and posts a complete {@link HarnessStateSnapshot} for `conversationId` to the webview. */
	private postHarnessStateSync(
		conversationId: string,
		switchGeneration: number = this.switchGeneration
	): void {
		const runtime = this.runtimeRegistry.getOrCreate(conversationId);
		const activeSession: ActiveSessionSnapshot | undefined =
			this.deps.harnessSessionManager.getActiveSession(conversationId);

		const availableHarnesses = this.buildHarnessSummaryList(conversationId);
		const activeHarnessId =
			activeSession?.harnessId ??
			this.resolveTargetHarnessId(conversationId) ??
			availableHarnesses[0]?.id;

		const authMethodsView: HarnessAuthMethodView[] | undefined = runtime.authMethods?.map(
			(method) => ({
				id: method.id,
				name: method.name,
				description: method.description,
			})
		);

		const queuedSwitch = runtime.queuedSwitch
			? {
					harnessId: runtime.queuedSwitch.harnessId,
					harnessDisplayName: runtime.queuedSwitch.harnessId
						? this.getHarnessDisplayName(runtime.queuedSwitch.harnessId)
						: undefined,
					modelId: runtime.queuedSwitch.modelId,
					modelLabel: runtime.queuedSwitch.modelId
						? activeSession?.sessionInfo.models?.find(
								(m) => m.id === runtime.queuedSwitch?.modelId
							)?.label ?? runtime.queuedSwitch.modelId
						: undefined,
				}
			: undefined;

		const snapshot: HarnessStateSnapshot = {
			conversationId,
			switchGeneration,
			activeHarnessId,
			availableHarnesses,
			capabilities: toWebviewCapabilities(activeSession?.capabilities),
			models: (activeSession?.sessionInfo.models ?? []).map((item) => ({
				id: item.id,
				label: item.label,
				description: item.description,
				...(item.maxInputTokens ? { maxInputTokens: item.maxInputTokens } : {}),
			})),
			currentModelId: activeSession?.sessionInfo.currentModelId ?? runtime.selectedModelId,
			modes: (activeSession?.sessionInfo.modes ?? []).map((item) => ({
				id: item.id,
				label: item.label,
				description: item.description,
			})),
			currentModeId: activeSession?.sessionInfo.currentModeId ?? runtime.selectedModeId,
			effortLevels: (activeSession?.sessionInfo.effortLevels ?? []).map((item) => ({
				id: item.id,
				label: item.label,
				description: item.description,
			})),
			currentEffortId: activeSession?.sessionInfo.currentEffortId ?? runtime.selectedEffortId,
			slashCommands: (activeSession?.sessionInfo.slashCommands ?? []).map((cmd) => ({
				name: cmd.name,
				description: cmd.description,
			})),
			connectionState: activeSession ? 'ready' : runtime.connectionState,
			authMethods: authMethodsView,
			errorMessage: runtime.lastErrorMessage,
			activeTurn: runtime.activeTurn ? { ...runtime.activeTurn } : undefined,
			queuedSwitch,
			previousHarnessId: runtime.previousHarnessId,
			previousHarnessDisplayName: runtime.previousHarnessId
				? this.getHarnessDisplayName(runtime.previousHarnessId)
				: undefined,
			contextWindow: runtime.lastContextWindow,
			isRefreshingHarnesses: this.isRefreshingHarnesses,
		};

		this.deps.postToWebview({
			type: 'syncHarnessState',
			...snapshot,
		});
	}

	/** Asynchronously verifies tool call file locations and posts a lightweight patch when still active. */
	private async verifyAndPatchToolLocations(
		conversationId: string,
		messageId: string,
		toolCallId: string,
		rawLocations: readonly VerifiedToolLocation[]
	): Promise<void> {
		try {
			const sessionCwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
			const verified = await this.locationVerifier.verifyLocations(rawLocations, sessionCwd);
			const runtime = this.runtimeRegistry.get(conversationId);
			if (!runtime) {
				return;
			}
			const current = runtime.toolCallsById.get(toolCallId);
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
			runtime.toolCallsById.set(toolCallId, patched);
			runtime.messageStore.patchToolCallLocations(messageId, toolCallId, verified);
			if (this.isConversationActive(conversationId)) {
				this.deps.postToWebview({
					type: 'toolCallUpdated',
					conversationId,
					switchGeneration: this.switchGeneration,
					deltaSeq: this.runtimeRegistry.nextDeltaSeq(conversationId, messageId),
					messageId,
					toolCall: patched,
				});
			}
		} catch (error) {
			logger.debug(LOG_SCOPES.SIDE_PANEL, 'Tool location verification failed', () => ({
				conversationId,
				toolCallId,
				error,
			}));
		}
	}

	/** Combines configured harnesses with cached CLI probe statuses for the Agent dropdown. */
	private buildHarnessSummaryList(conversationId: string): HarnessSummaryView[] {
		const configs = this.deps.harnessRegistry.getConfigs().filter((cfg) => cfg.enabled);
		const probeById = new Map(
			this.deps.harnessRegistry.getCachedProbes().map((probe) => [probe.id, probe])
		);
		const activeSession = this.deps.harnessSessionManager.getActiveSession(conversationId);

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

	/** Creates `MessageStoreMutationHooks` bound to a specific `conversationId`. */
	private createPersistenceHooksForConversation(conversationId: string) {
		return {
			onMessageAdded: (message: ChatMessage) => {
				void this.persistMessageAsync(conversationId, message);
			},
			onDeltaDirty: (messageId: string) => {
				const timerKey = `${conversationId}:${messageId}`;
				if (!this.checkpointTimers.has(timerKey)) {
					this.scheduleCheckpointTimer(
						conversationId,
						messageId,
						WORKSPACE_STORAGE.LIMITS.STREAM_CHECKPOINT_INTERVAL_MS,
						'checkpoint'
					);
				}
			},
			onMessageMutated: (message: ChatMessage, reason: 'turn_state' | 'enrichment') => {
				if (reason === 'turn_state') {
					this.scheduleCheckpointTimer(
						conversationId,
						message.id,
						WORKSPACE_STORAGE.LIMITS.TURN_STATE_DEBOUNCE_MS,
						'checkpoint'
					);
				} else {
					this.scheduleCheckpointTimer(
						conversationId,
						message.id,
						WORKSPACE_STORAGE.LIMITS.ENRICHMENT_DEBOUNCE_MS,
						'enrichment'
					);
				}
			},
			onMessageFinalized: (message: ChatMessage) => {
				this.cancelCheckpointTimer(conversationId, message.id);
				void this.persistMessageAsync(conversationId, message);
			},
		};
	}

	/** Arms or replaces a per-conversation, per-message debounced persistence timer. */
	private scheduleCheckpointTimer(
		conversationId: string,
		messageId: string,
		delayMs: number,
		mode: 'checkpoint' | 'enrichment'
	): void {
		const key = `${conversationId}:${messageId}`;
		const existing = this.checkpointTimers.get(key);
		if (existing) {
			clearTimeout(existing.timer);
		}
		const timer = setTimeout(() => {
			this.checkpointTimers.delete(key);
			const runtime = this.runtimeRegistry.get(conversationId);
			const current = runtime?.messageStore.getMessageById(messageId);
			if (!current) {
				return;
			}
			const snapshot = cloneChatMessage(current);
			if (mode === 'checkpoint') {
				void this.checkpointMessageAsync(conversationId, snapshot);
			} else {
				void this.persistMessageAsync(conversationId, snapshot);
			}
		}, delayMs);
		this.checkpointTimers.set(key, { conversationId, messageId, timer, mode });
	}

	/** Cancels any pending debounced persistence timer for a specific conversation message. */
	private cancelCheckpointTimer(conversationId: string, messageId: string): void {
		const key = `${conversationId}:${messageId}`;
		const existing = this.checkpointTimers.get(key);
		if (existing) {
			clearTimeout(existing.timer);
			this.checkpointTimers.delete(key);
		}
	}

	/** Persists a full message update (`<id>.json` + `index.json`) to `conversationId`. */
	private async persistMessageAsync(conversationId: string, message: ChatMessage): Promise<void> {
		try {
			await this.deps.conversationStore.upsertMessage(conversationId, message);
			this.deps.onConversationStatusChanged?.(conversationId);
		} catch (error) {
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to persist message to ConversationStore', () => ({
				conversationId,
				messageId: message.id,
				error: error instanceof Error ? error.message : String(error),
			}));
		}
	}

	/** Persists a mid-stream checkpoint (`<id>.json` only, zero `index.json` churn). */
	private async checkpointMessageAsync(
		conversationId: string,
		message: ChatMessage
	): Promise<void> {
		try {
			await this.deps.conversationStore.checkpointMessage(conversationId, message);
		} catch (error) {
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to checkpoint message to ConversationStore', () => ({
				conversationId,
				messageId: message.id,
				error: error instanceof Error ? error.message : String(error),
			}));
		}
	}

	/** Records a turn-to-message mapping in a bounded 20-entry LRU map for late `usage.updated` events. */
	private recordTurnMessageMapping(
		runtime: ConversationRuntime,
		turnId: string,
		messageId: string
	): void {
		runtime.turnToMessageId.delete(turnId);
		runtime.turnToMessageId.set(turnId, messageId);
		while (runtime.turnToMessageId.size > 20) {
			const oldestKey = runtime.turnToMessageId.keys().next().value;
			if (!oldestKey) {
				break;
			}
			runtime.turnToMessageId.delete(oldestKey);
		}
	}

	/** Rehydrates `runtime.diffsByToolCallId` from persisted `ChatMessage.toolCalls[]`. */
	private rehydrateDiffCacheFromMessages(
		runtime: ConversationRuntime,
		messages: readonly ChatMessage[]
	): void {
		for (const msg of messages) {
			if (!msg.toolCalls) {
				continue;
			}
			for (const call of msg.toolCalls) {
				if (call.diff) {
					runtime.diffsByToolCallId.set(call.toolCallId, { ...call.diff });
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
