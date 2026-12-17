import * as vscode from 'vscode';
import { LOG_SCOPES } from '../../constants';
import {
	createDefaultHarnessCapabilities,
	type ActiveSessionSnapshot,
	type HarnessAuthMethod,
	type HarnessCapabilities,
	type HarnessId,
	type HarnessRegistry,
	type HarnessSessionManager,
	type NormalizedHarnessEvent,
	type NormalizedTurnInput,
} from '../../harness';
import type { ConversationStore } from '../../stateStore/conversationStore';
import type { ChatMessage, MessageStore } from '../../stateStore/messageStore';
import { logger } from '../../utils/logger/logger';
import type {
	ExtensionToWebviewMessage,
	HarnessAuthMethodView,
	HarnessCapabilitiesView,
	HarnessConnectionState,
	HarnessStateSnapshot,
	HarnessSummaryView,
	WebviewToExtensionMessage,
} from './components/promptInput/config';

/** Host dependencies required by {@link HarnessMessageHandler}. */
export interface HarnessMessageHandlerDeps {
	conversationStore: ConversationStore;
	messageStore: MessageStore;
	harnessRegistry: HarnessRegistry;
	harnessSessionManager: HarnessSessionManager;
	postToWebview: (message: ExtensionToWebviewMessage) => void;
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

	private activeConversationId: string | undefined;
	private selectedHarnessId: HarnessId | undefined;
	private connectionState: HarnessConnectionState = 'disconnected';
	private authMethods: HarnessAuthMethod[] | undefined;
	private lastErrorMessage: string | undefined;
	private lastContextWindow: { used: number; size: number } | undefined;
	private activeTurn: { messageId: string; turnId: string; harnessId: HarnessId } | undefined;
	private readonly turnToMessageId = new Map<string, string>();
	private messagesHydrated = false;

	/** Creates a harness bridge handler and subscribes to session manager events. */
	public constructor(deps: HarnessMessageHandlerDeps) {
		this.deps = deps;
		this.eventSubscription = this.deps.harnessSessionManager.onEvent((event) => {
			this.handleHarnessEvent(event);
		});
	}

	/** Disposes the session manager event subscription. */
	public dispose(): void {
		this.eventSubscription.dispose();
	}

	/** Pushes refreshed harness discovery results and persisted messages once startup init finishes. */
	public notifyDiscoveryReady(): void {
		void this.hydrateConversationIfNeeded().then(() => {
			this.postHarnessStateSync();
		});
	}

	/**
	 * Re-hydrates the webview on `ready` with persisted messages (including any
	 * in-flight streaming assistant bubble) and the current harness state snapshot.
	 */
	public async syncToWebview(): Promise<void> {
		await this.hydrateConversationIfNeeded();
		this.deps.postToWebview({
			type: 'syncMessages',
			messages: this.deps.messageStore.getMessages(),
		});
		this.postHarnessStateSync();
	}

	/**
	 * Routes harness-specific webview messages (`selectHarness`, `setHarnessOption`,
	 * `cancelActiveTurn`, `triggerHarnessLogin`). Returns `true` when handled.
	 */
	public handleWebviewMessage(message: WebviewToExtensionMessage): boolean {
		switch (message.type) {
			case 'selectHarness': {
				void this.handleSelectHarness(message.harnessId as HarnessId);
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
		await this.deps.conversationStore.upsertMessage(conversationId, storedMessage);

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

			if (messageId) {
				this.turnToMessageId.set(turnId, messageId);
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
			logger.error(LOG_SCOPES.SIDE_PANEL, 'Failed to dispatch prompt to agent harness', {
				harnessId: targetHarnessId,
				error: errMsg,
			});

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
		} catch (error) {
			const errMsg = error instanceof Error ? error.message : String(error);
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to connect selected agent harness', {
				harnessId,
				error: errMsg,
			});
			if (isAuthErrorMessage(errMsg)) {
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

		this.postHarnessStateSync();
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
			logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to update harness session option', {
				key,
				value,
				error: errMsg,
			});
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

	/** Forwards normalized events emitted by {@link HarnessSessionManager} to the webview. */
	private handleHarnessEvent(event: NormalizedHarnessEvent): void {
		switch (event.type) {
			case 'session.ready': {
				this.connectionState = 'ready';
				this.lastErrorMessage = undefined;
				this.authMethods = undefined;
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
			case 'usage.updated': {
				if (event.usage.contextWindow) {
					this.lastContextWindow = event.usage.contextWindow;
				}
				const messageId = event.turnId
					? this.resolveMessageIdForTurn(event.turnId)
					: this.activeTurn?.messageId;
				const turnUsage = event.usage.turnUsage ?? event.usage.cumulativeUsage;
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
				this.turnToMessageId.delete(event.turnId);

				if (messageId) {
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
				this.postHarnessStateSync();
				break;
			}
			case 'harness.error': {
				this.lastErrorMessage = event.message;
				if (event.fatal) {
					this.connectionState = isAuthErrorMessage(event.message)
						? 'auth_required'
						: 'error';
				}
				this.postHarnessStateSync();
				break;
			}
			default:
				break;
		}
	}

	/** Loads persisted messages from the active conversation into `MessageStore` once. */
	private async hydrateConversationIfNeeded(): Promise<void> {
		if (this.messagesHydrated) {
			return;
		}
		await this.deps.conversationStore.initialize();
		const thread = await this.deps.conversationStore.getOrCreateActiveThread();
		this.activeConversationId = thread.id;
		if (thread.harnessId && !this.selectedHarnessId) {
			this.selectedHarnessId = thread.harnessId as HarnessId;
		}
		if (this.deps.messageStore.getMessages().length === 0 && thread.messages.length > 0) {
			this.deps.messageStore.replaceMessages(thread.messages);
		}
		this.messagesHydrated = true;
	}

	/** Ensures an active conversation thread exists and returns its ID. */
	private async ensureActiveConversationId(): Promise<string> {
		if (!this.messagesHydrated) {
			await this.hydrateConversationIfNeeded();
		}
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
		conversationId: string,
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
		void this.deps.conversationStore.upsertMessage(conversationId, finalized);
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
		};

		this.deps.postToWebview({
			type: 'syncHarnessState',
			...snapshot,
		});
	}

	/** Combines configured harnesses with cached CLI probe statuses for the Agent dropdown. */
	private buildHarnessSummaryList(): HarnessSummaryView[] {
		const configs = this.deps.harnessRegistry.getConfigs().filter((cfg) => cfg.enabled);
		const probeById = new Map(
			this.deps.harnessRegistry.getCachedProbes().map((probe) => [probe.id, probe])
		);

		return configs.map((cfg) => {
			const probe = probeById.get(cfg.id);
			let mappedStatus: HarnessSummaryView['status'] = 'not_installed';
			if (probe?.status === 'available' || probe?.status === 'unauthenticated') {
				mappedStatus = 'available';
			} else if (probe?.status === 'error') {
				mappedStatus = 'error';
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
			};
		});
	}
}
