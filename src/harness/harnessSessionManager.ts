import * as vscode from 'vscode';
import { HARNESS_CONFIG, LOG_SCOPES } from '../constants';
import {
	computePrefixHash,
	formatToolPayloadPreview,
} from '../stateStore/conversationSerializer';
import type { ConversationStore } from '../stateStore/conversationStore';
import type {
	MessageStore,
	ToolCallRecord,
} from '../stateStore/messageStore';
import { computeWorkspaceRootsHash } from '../stateStore/storage/pathSecurity';
import type { PersistedHarnessSession } from '../stateStore/storage/storageTypes';
import { logger } from '../utils/logger/logger';
import {
	ArenaRunner,
	type ArenaProgressEvent,
	type ArenaRunOptions,
	type ArenaRunResult,
} from './arenaRunner';
import {
	buildConversationHistoryPayload,
	computeHistoryBudgetTokens,
	computeHistorySyncPlan,
	extractSubstantiveMessages,
	resolveModelContextWindowTokens,
	verifyPrefixIntegrity,
	type ConversationHistoryPayload,
} from './conversationHistoryTransfer';
import { redactPayload, type HarnessDiagnosticsChannel } from './harnessDiagnosticsChannel';
import type { HarnessRegistry } from './harnessRegistry';
import type {
	ApprovalResolution,
	ConversationHarnessEvent,
	HarnessCapabilities,
	HarnessId,
	HarnessMcpServerConfig,
	HarnessSessionInfo,
	IHarnessAdapter,
	NormalizedHarnessEvent,
	NormalizedTurnInput,
	UserQuestionResolution,
} from './harnessTypes';
import {
	extractAdditionalDirectories,
	formatPromptSentToHarness,
} from './promptContextTranslator';

/** Optional overrides passed to {@link HarnessSessionManager.ensureSession}. */
export interface EnsureSessionOptions {
	requestedModelId?: string;
	forceFreshSession?: boolean;
}

/** Live snapshot of an active pooled harness session for a conversation thread. */
export interface ActiveSessionSnapshot {
	conversationId: string;
	harnessId: HarnessId;
	externalSessionId: string;
	capabilities: HarnessCapabilities;
	sessionInfo: HarnessSessionInfo;
}

/** Resolves a human-friendly model label from a {@link HarnessSessionInfo} model list. */
function resolveModelLabelFromSession(
	sessionInfo: HarnessSessionInfo,
	modelId?: string
): string | undefined {
	if (!modelId) {
		return undefined;
	}
	return sessionInfo.models?.find((m) => m.id === modelId)?.label ?? modelId;
}

/** Returns true when `sessionId` is a confirmed server/CLI ID rather than a provisional local placeholder. */
function isConfirmedSessionId(protocol: string, sessionId?: string): boolean {
	if (!sessionId) {
		return false;
	}
	if (protocol === 'vscode-lm') {
		return false;
	}
	if (protocol === 'claude-stream-json' && sessionId.startsWith('claude-')) {
		return false;
	}
	if (protocol === 'agy-stream-json' && sessionId.startsWith('agy-stream-')) {
		return false;
	}
	return true;
}

/** Turn-level state tracked while a streaming assistant response is in flight. */
interface ActiveTurnContext {
	turnId: string;
	messageId?: string;
	messageStore?: MessageStore;
	toolCalls: Map<string, ToolCallRecord>;
	startedAt: number;
	firstTokenAt?: number;
	thinkingStartedAt?: number;
	thinkingDurationMs?: number;
}

/** Pending coalesced text/thought delta buffers for a conversation turn. */
interface PendingDeltaBuffer {
	harnessId: HarnessId;
	sessionId: string;
	turnId: string;
	textDelta: string;
	thoughtDelta: string;
	timer?: NodeJS.Timeout;
}

/** Pooled adapter + session entry bound to a single conversation thread. */
interface PooledConversationSession {
	conversationId: string;
	harnessId: HarnessId;
	adapter: IHarnessAdapter;
	subscription: vscode.Disposable;
	capabilities: HarnessCapabilities;
	sessionInfo: HarnessSessionInfo;
	sessionIdConfirmed: boolean;
	cwd: string;
	workspaceRootsHash: string;
	boundAt: number;
	syncedUpToMessageId?: string;
	syncedMessageCount: number;
	prefixHash?: string;
	activeTurn?: ActiveTurnContext;
	deltaBuffer?: PendingDeltaBuffer;
	idleTimer?: NodeJS.Timeout;
	lastActivityAt: number;
}

/**
 * Orchestrates persistent agent harness sessions across conversations.
 * Maintains at most one live child process per conversation with idle eviction,
 * ~40 ms streaming delta coalescing, crash recovery via `resumeSession`,
 * startup-flag respawn + `session/load`, and clean teardown on deactivation.
 */
export class HarnessSessionManager {
	private readonly registry: HarnessRegistry;
	private readonly conversationStore: ConversationStore;
	private readonly diagnostics: HarnessDiagnosticsChannel;
	private readonly pool = new Map<string, PooledConversationSession>();
	private readonly connectingPromises = new Map<
		string,
		{ targetHarnessId: HarnessId; promise: Promise<ActiveSessionSnapshot> }
	>();
	private readonly eventEmitter = new vscode.EventEmitter<ConversationHarnessEvent>();
	private readonly arenaRunner: ArenaRunner;
	private mcpServerProvider?: () => HarnessMcpServerConfig | undefined;
	private hasPendingInteractionPredicate?: (conversationId: string) => boolean;
	private shutdownDisposePromises: Promise<unknown>[] = [];
	private disposePromise?: Promise<void>;

	/** Creates a session manager coordinating registry discovery and persisted conversations. */
	public constructor(
		registry: HarnessRegistry,
		conversationStore: ConversationStore,
		diagnostics: HarnessDiagnosticsChannel
	) {
		this.registry = registry;
		this.conversationStore = conversationStore;
		this.diagnostics = diagnostics;
		this.arenaRunner = new ArenaRunner(registry, diagnostics);
	}

	/** Registers an optional local IDE MCP server provider injected into connected sessions. */
	public setMcpServerProvider(
		provider?: () => HarnessMcpServerConfig | undefined
	): void {
		this.mcpServerProvider = provider;
	}

	/** Registers an optional predicate identifying threads with pending approvals/questions that must not be LRU-evicted. */
	public setHasPendingInteractionPredicate(
		predicate?: (conversationId: string) => boolean
	): void {
		this.hasPendingInteractionPredicate = predicate;
	}

	/** Subscribes to coalesced, normalized harness events tagged with their owning `conversationId`. */
	public onEvent(listener: (event: ConversationHarnessEvent) => void): vscode.Disposable {
		return this.eventEmitter.event(listener);
	}

	/** Subscribes to streaming progress events emitted during Arena Mode comparisons. */
	public onArenaEvent(listener: (event: ArenaProgressEvent) => void): vscode.Disposable {
		return this.arenaRunner.onEvent(listener);
	}

	/** Runs a parallel read-only 2-harness comparison via {@link ArenaRunner}. */
	public runArenaCompare(options: ArenaRunOptions): Promise<ArenaRunResult> {
		return this.arenaRunner.runComparison(options);
	}

	/** Returns the active pooled session snapshot for a conversation, if connected. */
	public getActiveSession(conversationId: string): ActiveSessionSnapshot | undefined {
		const entry = this.pool.get(conversationId);
		if (!entry) {
			return undefined;
		}
		return {
			conversationId: entry.conversationId,
			harnessId: entry.harnessId,
			externalSessionId: entry.sessionInfo.sessionId,
			capabilities: entry.capabilities,
			sessionInfo: entry.sessionInfo,
		};
	}

	/**
	 * Ensures a connected harness session exists for the given conversation thread.
	 * Reuses the existing pooled process when the harness matches, attempts `resumeSession`
	 * when recovering a persisted `externalSessionId`, and otherwise starts a new session.
	 */
	public async ensureSession(
		conversationId: string,
		requestedHarnessId?: HarnessId,
		options?: EnsureSessionOptions
	): Promise<ActiveSessionSnapshot> {
		const thread = this.conversationStore.getThread(conversationId);
		const targetHarnessId =
			requestedHarnessId ??
			(thread?.harnessId as HarnessId | undefined) ??
			this.pickDefaultHarnessId();

		if (!targetHarnessId) {
			throw new Error(
				'No available agent harness was found. Install a supported CLI (e.g. agy, copilot, gemini, opencode) or configure zolari.harnesses.'
			);
		}

		const inFlight = this.connectingPromises.get(conversationId);
		if (inFlight) {
			if (inFlight.targetHarnessId === targetHarnessId && !options?.forceFreshSession) {
				return inFlight.promise;
			}
			await inFlight.promise.catch(() => undefined);
		}

		const existing = this.pool.get(conversationId);
		if (existing && existing.harnessId === targetHarnessId && !options?.forceFreshSession) {
			this.touchIdleTimer(existing);
			return this.toSnapshot(existing);
		}

		const connectPromise = this.performEnsureSession(conversationId, targetHarnessId, options);
		this.connectingPromises.set(conversationId, {
			targetHarnessId,
			promise: connectPromise,
		});
		try {
			return await connectPromise;
		} finally {
			const current = this.connectingPromises.get(conversationId);
			if (current?.promise === connectPromise) {
				this.connectingPromises.delete(conversationId);
			}
		}
	}

	/** Internal single-flight session creation/resume body for {@link ensureSession}. */
	private async performEnsureSession(
		conversationId: string,
		targetHarnessId: HarnessId,
		options?: EnsureSessionOptions
	): Promise<ActiveSessionSnapshot> {
		const thread = this.conversationStore.getThread(conversationId);
		const existing = this.pool.get(conversationId);
		if (existing && existing.harnessId === targetHarnessId && !options?.forceFreshSession) {
			this.touchIdleTimer(existing);
			return this.toSnapshot(existing);
		}

		if (existing) {
			if (existing.activeTurn) {
				throw new Error(
					'Cannot switch agent harness while a turn is in progress. Cancel the active turn first.'
				);
			}
			await this.disposeConversationSession(conversationId, 'switch');
		}

		await this.evictLruIdleSessionsIfNeeded(conversationId);

		const config = this.registry.getConfig(targetHarnessId);
		const cwd =
			config?.cwd ??
			vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ??
			process.cwd();
		const workspaceRootsHash = computeWorkspaceRootsHash(
			(vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.toString())
		);

		const persistedRecord = thread?.harnessSessions?.[targetHarnessId];
		const priorMessages = extractSubstantiveMessages(thread?.messages ?? []);

		const desiredModelId =
			options?.requestedModelId ??
			persistedRecord?.lastModelId ??
			(thread?.harnessId === targetHarnessId ? thread.lastModelId : undefined) ??
			config?.defaults.model;
		const desiredModeId =
			persistedRecord?.lastModeId ??
			(thread?.harnessId === targetHarnessId ? thread.lastModeId : undefined) ??
			config?.defaults.mode;
		const desiredEffortId =
			persistedRecord?.lastEffortId ??
			(thread?.harnessId === targetHarnessId ? thread.lastEffortId : undefined) ??
			config?.defaults.effort;

		const adapter = await this.registry.createAdapter(targetHarnessId);
		let subscription: vscode.Disposable | undefined;
		try {
			const capabilities = await adapter.connect({
				cwd,
				connectTimeoutMs: config?.connectTimeoutMs,
			});

			let sessionInfo: HarnessSessionInfo;
			const injectedMcp = capabilities.mcpServerInjection
				? this.mcpServerProvider?.()
				: undefined;
			const mcpServers = injectedMcp ? [injectedMcp] : undefined;

			// Only resume when sessionId is server-confirmed, workspace roots match,
			// and the persisted prefix hash matches the exact current conversation.
			const canResumeUpToDate =
				!options?.forceFreshSession &&
				Boolean(persistedRecord?.externalSessionId) &&
				persistedRecord?.sessionIdConfirmed === true &&
				persistedRecord.workspaceRootsHash === workspaceRootsHash &&
				capabilities.sessionResume &&
				typeof adapter.resumeSession === 'function' &&
				priorMessages.length > 0 &&
				persistedRecord.syncedMessageCount === priorMessages.length &&
				verifyPrefixIntegrity(priorMessages, persistedRecord);

			let resumedWatermark: PersistedHarnessSession | undefined;
			if (canResumeUpToDate && persistedRecord?.externalSessionId && adapter.resumeSession) {
				try {
					sessionInfo = await adapter.resumeSession(persistedRecord.externalSessionId, {
						cwd,
						mcpServers,
						...(desiredModelId ? { modelId: desiredModelId } : {}),
						...(desiredModeId ? { modeId: desiredModeId } : {}),
						...(desiredEffortId ? { effortId: desiredEffortId } : {}),
					});
					resumedWatermark = persistedRecord;
					this.diagnostics.info(targetHarnessId, 'Resumed persisted session with verified watermark', {
						conversationId,
						externalSessionId: sessionInfo.sessionId,
						syncedMessageCount: persistedRecord.syncedMessageCount,
					});
				} catch (resumeError) {
					this.diagnostics.warn(
						targetHarnessId,
						'Failed to resume external session; starting fresh session for full history sync',
						resumeError
					);
					sessionInfo = await adapter.startSession({
						cwd,
						mcpServers,
						...(desiredModelId ? { modelId: desiredModelId } : {}),
						...(desiredModeId ? { modeId: desiredModeId } : {}),
						...(desiredEffortId ? { effortId: desiredEffortId } : {}),
					});
				}
			} else {
				sessionInfo = await adapter.startSession({
					cwd,
					mcpServers,
					...(desiredModelId ? { modelId: desiredModelId } : {}),
					...(desiredModeId ? { modeId: desiredModeId } : {}),
					...(desiredEffortId ? { effortId: desiredEffortId } : {}),
				});
			}

			const now = Date.now();
			const confirmed =
				resumedWatermark !== undefined ||
				isConfirmedSessionId(adapter.protocol, sessionInfo.sessionId);

			const pooled: PooledConversationSession = {
				conversationId,
				harnessId: targetHarnessId,
				adapter,
				subscription: new vscode.Disposable(() => {}),
				capabilities,
				sessionInfo,
				sessionIdConfirmed: confirmed,
				cwd,
				workspaceRootsHash,
				boundAt: resumedWatermark?.boundAt ?? now,
				syncedUpToMessageId: resumedWatermark?.syncedUpToMessageId,
				syncedMessageCount: resumedWatermark?.syncedMessageCount ?? 0,
				prefixHash: resumedWatermark?.prefixHash,
				lastActivityAt: now,
			};

			subscription = adapter.onEvent((event) => {
				this.handleAdapterEvent(pooled, event);
			});
			pooled.subscription = subscription;

			this.pool.set(conversationId, pooled);
			this.touchIdleTimer(pooled);

			// Apply desired options if startSession/resumeSession did not already honor them.
			const modelAllowed =
				!sessionInfo.models ||
				sessionInfo.models.length === 0 ||
				sessionInfo.models.some((m) => m.id === desiredModelId);
			if (desiredModelId && modelAllowed && pooled.sessionInfo.currentModelId !== desiredModelId) {
				await adapter
					.setSessionOption(pooled.sessionInfo.sessionId, 'model', desiredModelId)
					.catch((err: unknown) => {
						this.diagnostics.debug(targetHarnessId, 'Initial model option apply skipped', err);
					});
			}
			if (desiredModeId && pooled.sessionInfo.currentModeId !== desiredModeId) {
				await adapter
					.setSessionOption(pooled.sessionInfo.sessionId, 'mode', desiredModeId)
					.catch((err: unknown) => {
						this.diagnostics.debug(targetHarnessId, 'Initial mode option apply skipped', err);
					});
			}
			if (desiredEffortId && pooled.sessionInfo.currentEffortId !== desiredEffortId) {
				await adapter
					.setSessionOption(pooled.sessionInfo.sessionId, 'effort', desiredEffortId)
					.catch((err: unknown) => {
						this.diagnostics.debug(targetHarnessId, 'Initial effort option apply skipped', err);
					});
			}

			await this.conversationStore.updateThreadMetadata(conversationId, {
				harnessId: targetHarnessId,
				externalSessionId: pooled.sessionInfo.sessionId,
				...(pooled.sessionInfo.currentModelId
					? { lastModelId: pooled.sessionInfo.currentModelId }
					: {}),
				...(pooled.sessionInfo.currentModeId
					? { lastModeId: pooled.sessionInfo.currentModeId }
					: {}),
				...(pooled.sessionInfo.currentEffortId
					? { lastEffortId: pooled.sessionInfo.currentEffortId }
					: {}),
			});

			await this.persistPooledWatermark(pooled);

			return this.toSnapshot(pooled);
		} catch (error) {
			subscription?.dispose();
			await adapter.dispose();
			throw error;
		}
	}

	/**
	 * Sends a user prompt turn to the conversation's active harness session, computing
	 * declarative watermark-driven history synchronization so the target model always
	 * receives the complete prior conversation history whenever needed.
	 */
	public async sendPrompt(
		conversationId: string,
		input: NormalizedTurnInput,
		options?: {
			harnessId?: HarnessId;
			messageStore?: MessageStore;
			userMessageId?: string;
		}
	): Promise<{ turnId: string; messageId?: string }> {
		await this.ensureSession(conversationId, options?.harnessId);
		const pooled = this.pool.get(conversationId);
		if (!pooled) {
			throw new Error(`No active harness session for conversation "${conversationId}".`);
		}
		if (pooled.activeTurn) {
			throw new Error('A turn is already in progress for this conversation.');
		}

		this.touchIdleTimer(pooled);

		// Log any attached directories outside the workspace root for diagnostics
		const workspaceRoots = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
		const extraDirs = extractAdditionalDirectories(input.attachedContext ?? [], workspaceRoots);
		if (extraDirs.length > 0) {
			this.diagnostics.debug(pooled.harnessId, 'Turn references external directories', {
				extraDirs,
			});
		}

		// Compute declarative history sync plan from canonical conversation messages
		// strictly excluding the brand-new user message currently being sent.
		const excludeIds = options?.userMessageId ? new Set([options.userMessageId]) : undefined;
		const sourceMessages =
			options?.messageStore?.getMessages() ??
			this.conversationStore.getThread(conversationId)?.messages ??
			[];
		const priorMessages = extractSubstantiveMessages(sourceMessages, excludeIds);

		const syncPlan = computeHistorySyncPlan({
			priorMessages,
			watermark: {
				externalSessionId: pooled.sessionInfo.sessionId,
				sessionIdConfirmed: pooled.sessionIdConfirmed,
				syncedUpToMessageId: pooled.syncedUpToMessageId,
				syncedMessageCount: pooled.syncedMessageCount,
				prefixHash: pooled.prefixHash,
			},
			isLivePooledSession: true,
			supportsSessionResume: pooled.capabilities.sessionResume,
		});

		let historyTransfer: ConversationHistoryPayload | undefined;
		if (syncPlan.mode !== 'none' && syncPlan.messagesToTransfer.length > 0) {
			const modelMaxTokens = resolveModelContextWindowTokens(
				pooled.sessionInfo.currentModelId,
				pooled.sessionInfo.models
			);
			const targetBudgetTokens = computeHistoryBudgetTokens(modelMaxTokens, input.text);
			const lastAssistant = [...priorMessages]
				.reverse()
				.find((msg) => msg.role === 'assistant');
			historyTransfer = buildConversationHistoryPayload({
				mode: syncPlan.mode,
				messages: syncPlan.messagesToTransfer,
				allPriorMessages: priorMessages,
				fromHarnessId: lastAssistant?.harnessId,
				toHarnessId: pooled.harnessId,
				toModelId: pooled.sessionInfo.currentModelId,
				targetBudgetTokens,
			});
			this.diagnostics.info(pooled.harnessId, 'Prepared complete history transfer payload', {
				conversationId,
				mode: historyTransfer.mode,
				reason: syncPlan.reason,
				turnsIncluded: historyTransfer.includedTurns.length,
				omittedTurns: historyTransfer.omittedOlderTurnsCount,
				compactionTier: historyTransfer.compactionTier,
				estimatedTokens: historyTransfer.estimatedTokens,
				targetBudgetTokens: historyTransfer.targetBudgetTokens,
			});
		}

		const wireInput: NormalizedTurnInput = historyTransfer
			? { ...input, historyTransfer }
			: input;

		let sentPrompt: string = wireInput.text;
		try {
			sentPrompt = await formatPromptSentToHarness(wireInput, {
				useAcpContentBlocks:
					pooled.adapter.protocol === 'acp' && pooled.capabilities.embeddedContextBlocks,
			});
		} catch (error) {
			this.diagnostics.debug(
				pooled.harnessId,
				'Failed to format sentPrompt snapshot; falling back to raw user text',
				error
			);
		}
		if (options?.messageStore && options?.userMessageId) {
			options.messageStore.setMessageSentPrompt(
				options.userMessageId,
				sentPrompt,
				pooled.harnessId
			);
		}

		logger.info(LOG_SCOPES.HARNESS, `[${pooled.harnessId}] Harness <- sendTurn`, () =>
			redactPayload({
				conversationId,
				sessionId: pooled.sessionInfo.sessionId,
				historySyncMode: syncPlan.mode,
				historyTurns: historyTransfer?.includedTurns.length ?? 0,
				compactionTier: historyTransfer?.compactionTier,
				text: input.text,
				attachedContext: (wireInput.attachedContext ?? []).map((item) => ({
					id: item.id,
					kind: item.kind,
					path: item.relativePath || item.path,
					...(item.kind === 'lines'
						? { startLine: item.startLine, endLine: item.endLine }
						: {}),
				})),
				inlineMentionsCount: wireInput.inlineMentions?.length ?? 0,
				selectedOptions: wireInput.selectedOptions,
			})
		);

		const turnStartedAt = Date.now();
		const { turnId } = await pooled.adapter.sendTurn(pooled.sessionInfo.sessionId, wireInput);
		let messageId: string | undefined;

		if (options?.messageStore) {
			const harnessDisplayName =
				this.registry.getConfig(pooled.harnessId)?.displayName ??
				pooled.adapter.displayName;
			const modelLabel = resolveModelLabelFromSession(
				pooled.sessionInfo,
				pooled.sessionInfo.currentModelId
			);
			const placeholder = options.messageStore.createAssistantPlaceholder({
				harnessId: pooled.harnessId,
				harnessDisplayName,
				externalSessionId: pooled.sessionInfo.sessionId,
				turnId,
				modelId: pooled.sessionInfo.currentModelId,
				modelLabel,
			});
			messageId = placeholder.id;
		}

		pooled.activeTurn = {
			turnId,
			messageId,
			messageStore: options?.messageStore,
			toolCalls: new Map(),
			startedAt: turnStartedAt,
		};

		if (historyTransfer) {
			this.eventEmitter.fire({
				conversationId,
				event: {
					type: 'history.transferred',
					harnessId: pooled.harnessId,
					sessionId: pooled.sessionInfo.sessionId,
					turnId,
					mode: historyTransfer.mode,
					turnCount: historyTransfer.includedTurns.length,
					compactionTier: historyTransfer.compactionTier,
					compactionTierIndex: historyTransfer.compactionTierIndex,
					targetBudgetTokens: historyTransfer.targetBudgetTokens,
				},
			});
		}

		return { turnId, messageId };
	}

	/** Cancels an active in-flight turn for a conversation without tearing down the process. */
	public async cancelActiveTurn(conversationId: string): Promise<void> {
		const pooled = this.pool.get(conversationId);
		if (!pooled) {
			return;
		}
		logger.debug(LOG_SCOPES.HARNESS, `[${pooled.harnessId}] Harness <- cancelTurn`, () => ({
			conversationId,
			sessionId: pooled.sessionInfo.sessionId,
			turnId: pooled.activeTurn?.turnId,
		}));
		await pooled.adapter.cancelTurn(pooled.sessionInfo.sessionId, pooled.activeTurn?.turnId);
	}

	/** Resolves a pending tool-approval or agent-question prompt for a conversation. */
	public async resolveInteraction(
		conversationId: string,
		requestId: string,
		resolution: ApprovalResolution | UserQuestionResolution
	): Promise<void> {
		const pooled = this.pool.get(conversationId);
		if (!pooled) {
			return;
		}
		logger.debug(LOG_SCOPES.HARNESS, `[${pooled.harnessId}] Harness <- resolveInteraction`, () =>
			redactPayload({ conversationId, requestId, resolution })
		);
		await pooled.adapter.resolveInteraction(requestId, resolution);
	}

	/**
	 * Updates a dynamic session option (`model`, `mode`, `effort`) on the active harness.
	 * Falls back to respawning the session with the requested model when the adapter does
	 * not support live model switching or rejects the option change.
	 */
	public async setSessionOption(
		conversationId: string,
		key: 'model' | 'mode' | 'effort' | string,
		value: string | boolean
	): Promise<void> {
		const pooled = this.pool.get(conversationId);
		if (!pooled) {
			throw new Error(`No active harness session for conversation "${conversationId}".`);
		}
		if (pooled.activeTurn) {
			throw new Error(
				'Cannot change harness options while a turn is in progress. Cancel or wait for the active turn first.'
			);
		}
		this.touchIdleTimer(pooled);
		logger.debug(LOG_SCOPES.HARNESS, `[${pooled.harnessId}] Harness <- setSessionOption`, () => ({
			conversationId,
			sessionId: pooled.sessionInfo.sessionId,
			key,
			value,
		}));

		if (key === 'model' && typeof value === 'string') {
			if (pooled.capabilities.liveModelSwitch) {
				try {
					await pooled.adapter.setSessionOption(pooled.sessionInfo.sessionId, key, value);
				} catch (error) {
					this.diagnostics.warn(
						pooled.harnessId,
						'Live model switch failed; respawning session with requested model',
						error
					);
					await this.ensureSession(conversationId, pooled.harnessId, {
						requestedModelId: value,
						forceFreshSession: true,
					});
					return;
				}
			} else {
				await pooled.adapter.setSessionOption(pooled.sessionInfo.sessionId, key, value);
				// Flag-based adapters respawn with new CLI flags; reset watermark if session cannot resume cleanly.
				if (!pooled.sessionIdConfirmed || pooled.adapter.protocol === 'agy-stream-json') {
					pooled.syncedUpToMessageId = undefined;
					pooled.syncedMessageCount = 0;
					pooled.prefixHash = undefined;
				}
			}
		} else {
			await pooled.adapter.setSessionOption(pooled.sessionInfo.sessionId, key, value);
		}

		await this.persistPooledWatermark(pooled);
	}

	/**
	 * Disposes the current harness process for a conversation, reloads settings from
	 * {@link HarnessRegistry}, respawns with updated startup flags, and reloads the
	 * prior `externalSessionId` via `session/load` when supported.
	 */
	public async respawnConversationSession(
		conversationId: string
	): Promise<ActiveSessionSnapshot> {
		const existing = this.pool.get(conversationId);
		const harnessId = existing?.harnessId;
		await this.disposeConversationSession(conversationId);
		await this.registry.reloadConfigs();
		return this.ensureSession(conversationId, harnessId);
	}

	/** Restarts all active pooled harness processes and refreshes CLI discovery. */
	public async restartAllSessions(): Promise<void> {
		const ids = [...this.pool.keys()];
		for (const id of ids) {
			await this.disposeConversationSession(id);
		}
		await this.registry.discoverAll();
		this.diagnostics.info('sessionManager', 'Restarted all active harness sessions', {
			restartedCount: ids.length,
		});
	}

	/** Synchronously flushes any buffered text/thought deltas for a conversation to `MessageStore`. */
	public flushActiveDeltaBuffer(conversationId: string): void {
		const pooled = this.pool.get(conversationId);
		if (pooled) {
			this.flushDeltaBuffer(pooled);
		}
	}

	/**
	 * Phase 1 synchronous shutdown freeze: flushes all active delta buffers, marks every
	 * in-flight streaming turn `'interrupted'` (`interruptedReason: 'extension_host_restarted'`)
	 * with in-progress tool calls marked `'failed'`, clears timers, and issues non-blocking
	 * child process disposal without awaiting RPC turn-cancel waits.
	 */
	public prepareShutdownSync(): void {
		const entries = [...this.pool.values()];
		this.pool.clear();
		for (const pooled of entries) {
			this.flushDeltaBuffer(pooled);
			this.finalizeInterruptedTurnSync(pooled, 'shutdown');
			if (pooled.idleTimer) {
				clearTimeout(pooled.idleTimer);
				pooled.idleTimer = undefined;
			}
			pooled.subscription.dispose();
			this.shutdownDisposePromises.push(
				Promise.resolve()
					.then(() => pooled.adapter.dispose())
					.catch(() => undefined)
			);
		}
		this.shutdownDisposePromises.push(
			Promise.resolve()
				.then(() => this.arenaRunner.dispose())
				.catch(() => undefined)
		);
	}

	/**
	 * Phase 3 bounded wait for child processes initiated by {@link prepareShutdownSync} to exit,
	 * capping total wait time at `timeoutMs`.
	 */
	public async awaitProcessExit(timeoutMs = 500): Promise<void> {
		const pending = this.shutdownDisposePromises;
		this.shutdownDisposePromises = [];
		if (pending.length === 0) {
			return;
		}
		let timer: NodeJS.Timeout | undefined;
		try {
			await Promise.race([
				Promise.allSettled(pending),
				new Promise<void>((resolve) => {
					timer = setTimeout(resolve, Math.max(0, timeoutMs));
				}),
			]);
		} finally {
			if (timer) {
				clearTimeout(timer);
			}
		}
	}

	/** Disposes a single pooled conversation session and clears its timers and delta buffers. */
	public async disposeConversationSession(
		conversationId: string,
		reason: 'shutdown' | 'idle' | 'switch' | 'delete' = 'switch',
		options?: { suppressEvents?: boolean }
	): Promise<void> {
		const pooled = this.pool.get(conversationId);
		if (!pooled) {
			return;
		}
		this.pool.delete(conversationId);
		if (options?.suppressEvents) {
			if (pooled.deltaBuffer?.timer) {
				clearTimeout(pooled.deltaBuffer.timer);
			}
			pooled.deltaBuffer = undefined;
		} else {
			this.flushDeltaBuffer(pooled);
		}
		if (reason === 'delete' && pooled.activeTurn) {
			let cancelTimer: NodeJS.Timeout | undefined;
			try {
				await Promise.race([
					pooled.adapter
						.cancelTurn(pooled.sessionInfo.sessionId, pooled.activeTurn.turnId)
						.catch(() => undefined),
					new Promise<void>((resolve) => {
						cancelTimer = setTimeout(resolve, 500);
					}),
				]);
			} finally {
				if (cancelTimer) {
					clearTimeout(cancelTimer);
				}
			}
		}
		if (!options?.suppressEvents) {
			this.finalizeInterruptedTurnSync(pooled, reason);
		} else {
			pooled.activeTurn = undefined;
		}
		if (pooled.idleTimer) {
			clearTimeout(pooled.idleTimer);
			pooled.idleTimer = undefined;
		}
		pooled.subscription.dispose();
		await pooled.adapter.dispose();
	}

	/** Single-flight disposal terminating every active child process and releasing all resources. */
	public dispose(): Promise<void> {
		if (!this.disposePromise) {
			this.disposePromise = (async () => {
				this.prepareShutdownSync();
				await this.awaitProcessExit(500);
				this.eventEmitter.dispose();
			})();
		}
		return this.disposePromise;
	}

	/** Synchronously marks an active streaming turn as `'interrupted'` before tearing down its adapter. */
	private finalizeInterruptedTurnSync(
		pooled: PooledConversationSession,
		reason: 'shutdown' | 'idle' | 'switch' | 'delete'
	): void {
		const activeTurn = pooled.activeTurn;
		pooled.activeTurn = undefined;
		if (!activeTurn?.messageStore || !activeTurn.messageId) {
			return;
		}
		const msg = activeTurn.messageStore.getMessageById(activeTurn.messageId);
		if (!msg || msg.status !== 'streaming') {
			return;
		}
		if (activeTurn.toolCalls.size > 0) {
			const updatedTools: ToolCallRecord[] = [];
			for (const call of activeTurn.toolCalls.values()) {
				updatedTools.push(
					call.status === 'pending' || call.status === 'running'
						? { ...call, status: 'failed' }
						: { ...call }
				);
			}
			activeTurn.messageStore.updateMessageTurnState(activeTurn.messageId, {
				toolCalls: updatedTools,
			});
		}
		const completedAt = Date.now();
		const durationMs = Math.max(0, completedAt - activeTurn.startedAt);
		const firstTokenMs =
			activeTurn.firstTokenAt !== undefined
				? Math.max(0, activeTurn.firstTokenAt - activeTurn.startedAt)
				: undefined;
		const thinkingDurationMs =
			activeTurn.thinkingDurationMs ??
			(activeTurn.thinkingStartedAt !== undefined
				? Math.max(0, completedAt - activeTurn.thinkingStartedAt)
				: undefined);
		activeTurn.messageStore.finalizeMessage(
			activeTurn.messageId,
			'interrupted',
			'Response interrupted before completion.',
			{
				completedAt,
				durationMs,
				firstTokenMs,
				thinkingDurationMs,
				interruptedReason:
					reason === 'shutdown' ? 'extension_host_restarted' : 'session_disposed',
			}
		);
	}

	/** Selects the first available discovered harness ID when no explicit harness is requested. */
	private pickDefaultHarnessId(): HarnessId | undefined {
		const probes = this.registry.getCachedProbes();
		const firstAvailable = probes.find((probe) => probe.status === 'available');
		if (firstAvailable) {
			return firstAvailable.id;
		}
		return this.registry.getConfigs().find((cfg) => cfg.enabled)?.id;
	}

	/** Evicts least-recently-used idle sessions when the live process pool reaches {@link HARNESS_CONFIG.MAX_POOLED_SESSIONS}. */
	private async evictLruIdleSessionsIfNeeded(excludeConversationId: string): Promise<void> {
		while (this.pool.size >= HARNESS_CONFIG.MAX_POOLED_SESSIONS) {
			let oldest: PooledConversationSession | undefined;
			for (const entry of this.pool.values()) {
				if (entry.conversationId === excludeConversationId) {
					continue;
				}
				if (entry.activeTurn) {
					continue;
				}
				if (this.hasPendingInteractionPredicate?.(entry.conversationId)) {
					continue;
				}
				if (!oldest || entry.lastActivityAt < oldest.lastActivityAt) {
					oldest = entry;
				}
			}
			if (!oldest) {
				break;
			}
			this.diagnostics.info(oldest.harnessId, 'Evicting LRU idle harness session', {
				conversationId: oldest.conversationId,
				poolSize: this.pool.size,
			});
			await this.disposeConversationSession(oldest.conversationId, 'idle');
		}
	}

	/** Resets the idle eviction timer for a pooled conversation session. */
	private touchIdleTimer(pooled: PooledConversationSession): void {
		pooled.lastActivityAt = Date.now();
		if (pooled.idleTimer) {
			clearTimeout(pooled.idleTimer);
		}
		const idleTimeoutMs =
			this.registry.getConfig(pooled.harnessId)?.idleTimeoutMs ??
			HARNESS_CONFIG.DEFAULT_IDLE_TIMEOUT_MS;
		pooled.idleTimer = setTimeout(() => {
			if (pooled.activeTurn || this.hasPendingInteractionPredicate?.(pooled.conversationId)) {
				this.touchIdleTimer(pooled);
				return;
			}
			this.diagnostics.info(pooled.harnessId, 'Evicting idle harness session', {
				conversationId: pooled.conversationId,
			});
			void this.disposeConversationSession(pooled.conversationId, 'idle');
		}, idleTimeoutMs);
	}

	/**
	 * Processes an inbound adapter event, coalescing high-frequency text/thought deltas
	 * on a ~40 ms cadence while updating `MessageStore` and `ConversationStore`.
	 */
	private handleAdapterEvent(
		pooled: PooledConversationSession,
		event: NormalizedHarnessEvent
	): void {
		this.touchIdleTimer(pooled);

		if (event.type === 'session.ready') {
			const prevSessionId = pooled.sessionInfo.sessionId;
			const prevModelId = pooled.sessionInfo.currentModelId;
			pooled.sessionInfo = event.session;

			const nowConfirmed = isConfirmedSessionId(
				pooled.adapter.protocol,
				event.session.sessionId
			);
			const sessionChanged =
				event.session.sessionId !== prevSessionId ||
				(nowConfirmed && !pooled.sessionIdConfirmed);
			if (nowConfirmed) {
				pooled.sessionIdConfirmed = true;
			}
			if (sessionChanged) {
				void this.persistPooledWatermark(pooled);
			}

			// Refine active streaming placeholder attribution when init resolves a model alias.
			if (
				pooled.activeTurn?.messageStore &&
				pooled.activeTurn.messageId &&
				event.session.currentModelId &&
				event.session.currentModelId !== prevModelId
			) {
				const modelLabel = resolveModelLabelFromSession(
					event.session,
					event.session.currentModelId
				);
				pooled.activeTurn.messageStore.updateMessageTurnState(
					pooled.activeTurn.messageId,
					{
						modelId: event.session.currentModelId,
						...(modelLabel ? { modelLabel } : {}),
					}
				);
			}

			logger.debug(LOG_SCOPES.HARNESS, `[${pooled.harnessId}] Harness -> session.ready`, () =>
				redactPayload(event.session)
			);
			this.eventEmitter.fire({
				conversationId: pooled.conversationId,
				event,
			});
			return;
		}

		if (event.type === 'assistant.text.delta' || event.type === 'assistant.thought.delta') {
			this.bufferDelta(pooled, event);
			return;
		}

		// Flush any buffered deltas immediately before structured turn events or completion.
		this.flushDeltaBuffer(pooled);

		const activeTurn = pooled.activeTurn;
		if (activeTurn?.messageStore && activeTurn.messageId) {
			if (event.type === 'plan.updated') {
				activeTurn.messageStore.updateMessageTurnState(activeTurn.messageId, {
					planSteps: event.steps,
				});
			} else if (event.type === 'tool.started') {
				const inputPreview = formatToolPayloadPreview(event.input);
				activeTurn.toolCalls.set(event.toolCallId, {
					toolCallId: event.toolCallId,
					kind: event.kind,
					title: event.title,
					status: event.status,
					input: event.input,
					...(inputPreview !== undefined ? { inputPreview } : {}),
					locations: event.locations,
				});
				activeTurn.messageStore.updateMessageTurnState(activeTurn.messageId, {
					toolCalls: [...activeTurn.toolCalls.values()],
				});
			} else if (event.type === 'tool.updated') {
				const existing = activeTurn.toolCalls.get(event.toolCallId);
				if (existing) {
					const inputPreview =
						event.input !== undefined
							? formatToolPayloadPreview(event.input)
							: existing.inputPreview;
					const outputPreview =
						event.output !== undefined
							? formatToolPayloadPreview(event.output)
							: existing.outputPreview;
					activeTurn.toolCalls.set(event.toolCallId, {
						...existing,
						...(event.kind ? { kind: event.kind } : {}),
						...(event.title ? { title: event.title } : {}),
						...(event.status ? { status: event.status } : {}),
						...(event.input !== undefined ? { input: event.input } : {}),
						...(event.output !== undefined ? { output: event.output } : {}),
						...(inputPreview !== undefined ? { inputPreview } : {}),
						...(outputPreview !== undefined ? { outputPreview } : {}),
						...(event.locations ? { locations: event.locations } : {}),
					});
					activeTurn.messageStore.updateMessageTurnState(activeTurn.messageId, {
						toolCalls: [...activeTurn.toolCalls.values()],
					});
				}
			} else if (event.type === 'tool.completed') {
				const existing = activeTurn.toolCalls.get(event.toolCallId);
				if (existing) {
					const outputPreview =
						event.output !== undefined
							? formatToolPayloadPreview(event.output)
							: existing.outputPreview;
					activeTurn.toolCalls.set(event.toolCallId, {
						...existing,
						status: event.status,
						...(event.output !== undefined ? { output: event.output } : {}),
						...(outputPreview !== undefined ? { outputPreview } : {}),
						...(event.locations ? { locations: event.locations } : {}),
					});
					activeTurn.messageStore.updateMessageTurnState(activeTurn.messageId, {
						toolCalls: [...activeTurn.toolCalls.values()],
					});
				}
			} else if (event.type === 'diff.proposed' || event.type === 'diff.applied') {
				const existing = activeTurn.toolCalls.get(event.toolCallId);
				if (existing) {
					activeTurn.toolCalls.set(event.toolCallId, {
						...existing,
						diff: event.diff,
					});
				} else {
					// Synthesize an 'edit' ToolCallRecord for orphan diff events so reload "View Diff" always works.
					const fileLabel = event.diff.filePath.split(/[/\\]/).pop() || event.diff.filePath;
					activeTurn.toolCalls.set(event.toolCallId, {
						toolCallId: event.toolCallId,
						kind: 'edit',
						title: `Edit ${fileLabel}`,
						status: event.type === 'diff.applied' ? 'completed' : 'running',
						locations: [{ path: event.diff.filePath }],
						diff: event.diff,
					});
				}
				activeTurn.messageStore.updateMessageTurnState(activeTurn.messageId, {
					toolCalls: [...activeTurn.toolCalls.values()],
				});
			} else if (event.type === 'usage.updated') {
				const incoming = event.usage.turnUsage ?? event.usage.cumulativeUsage;
				const existingUsage = activeTurn.messageStore.getMessageById(
					activeTurn.messageId
				)?.usage;
				const mergedCostUsd =
					event.usage.costUsd ?? incoming?.costUsd ?? existingUsage?.costUsd;
				const mergedReasoning =
					incoming?.reasoningTokens ?? existingUsage?.reasoningTokens;
				if (incoming || mergedCostUsd !== undefined) {
					activeTurn.messageStore.updateMessageTurnState(activeTurn.messageId, {
						usage: {
							inputTokens: incoming?.inputTokens ?? existingUsage?.inputTokens ?? 0,
							cachedInputTokens:
								incoming?.cachedInputTokens ?? existingUsage?.cachedInputTokens ?? 0,
							outputTokens: incoming?.outputTokens ?? existingUsage?.outputTokens ?? 0,
							...(mergedReasoning !== undefined ? { reasoningTokens: mergedReasoning } : {}),
							...(mergedCostUsd !== undefined ? { costUsd: mergedCostUsd } : {}),
						},
					});
				}
			}
		}

		if (event.type === 'turn.completed') {
			let finalizedMessage:
				| ReturnType<MessageStore['finalizeMessage']>
				| undefined;
			if (activeTurn?.messageStore && activeTurn.messageId) {
				const existingMessage = activeTurn.messageStore.getMessageById(activeTurn.messageId);
				if (event.finalText && existingMessage && existingMessage.text.length === 0) {
					activeTurn.messageStore.appendMessageDelta(
						activeTurn.messageId,
						'text',
						event.finalText
					);
				}
				const finalStatus =
					event.status === 'success'
						? 'completed'
						: event.status === 'cancelled'
							? 'cancelled'
							: 'error';
				const completedAt = Date.now();
				const durationMs = Math.max(0, completedAt - activeTurn.startedAt);
				const firstTokenMs =
					activeTurn.firstTokenAt !== undefined
						? Math.max(0, activeTurn.firstTokenAt - activeTurn.startedAt)
						: undefined;
				const thinkingDurationMs =
					activeTurn.thinkingDurationMs ??
					(activeTurn.thinkingStartedAt !== undefined
						? Math.max(0, completedAt - activeTurn.thinkingStartedAt)
						: undefined);
				finalizedMessage = activeTurn.messageStore.finalizeMessage(
					activeTurn.messageId,
					finalStatus,
					event.error,
					{ completedAt, durationMs, firstTokenMs, thinkingDurationMs }
				);
			}
			logger.info(LOG_SCOPES.HARNESS, `[${pooled.harnessId}] Harness -> turn.completed`, () =>
				redactPayload({
					conversationId: pooled.conversationId,
					sessionId: event.sessionId,
					turnId: event.turnId,
					status: event.status,
					error: event.error,
					finalText: finalizedMessage?.text ?? event.finalText,
					thoughts: finalizedMessage?.thoughts,
					toolCallCount: finalizedMessage?.toolCalls?.length ?? 0,
					usage: finalizedMessage?.usage,
				})
			);
			// Transactionally advance watermark only after a successful or partial-cancelled turn.
			const shouldAdvanceWatermark =
				event.status === 'success' ||
				(event.status === 'cancelled' &&
					Boolean(finalizedMessage?.text.trim() || finalizedMessage?.toolCalls?.length));
			if (shouldAdvanceWatermark) {
				const allMsgs =
					activeTurn?.messageStore?.getMessages() ??
					this.conversationStore.getThread(pooled.conversationId)?.messages ??
					[];
				const substantive = extractSubstantiveMessages(allMsgs);
				const lastMsg = finalizedMessage ?? substantive[substantive.length - 1];
				if (lastMsg && substantive.length > 0) {
					pooled.syncedUpToMessageId = lastMsg.id;
					pooled.syncedMessageCount = substantive.length;
					pooled.prefixHash = computePrefixHash(substantive, lastMsg.id);
					void this.persistPooledWatermark(pooled);
				}
			}
			pooled.activeTurn = undefined;
		} else {
			logger.debug(LOG_SCOPES.HARNESS, `[${pooled.harnessId}] Harness -> ${event.type}`, () =>
				redactPayload(event)
			);
		}

		if (event.type === 'harness.error' && event.fatal) {
			if (pooled.activeTurn?.messageStore && pooled.activeTurn.messageId) {
				pooled.activeTurn.messageStore.finalizeMessage(
					pooled.activeTurn.messageId,
					'error',
					event.message
				);
			}
			pooled.activeTurn = undefined;
			void this.disposeConversationSession(pooled.conversationId);
		}

		this.eventEmitter.fire({
			conversationId: pooled.conversationId,
			event,
		});
	}

	/** Accumulates text/thought deltas and schedules a ~40 ms coalesced flush. */
	private bufferDelta(
		pooled: PooledConversationSession,
		event: Extract<
			NormalizedHarnessEvent,
			{ type: 'assistant.text.delta' | 'assistant.thought.delta' }
		>
	): void {
		if (!pooled.deltaBuffer) {
			pooled.deltaBuffer = {
				harnessId: event.harnessId,
				sessionId: event.sessionId,
				turnId: event.turnId,
				textDelta: '',
				thoughtDelta: '',
			};
		}

		if (event.delta && pooled.activeTurn) {
			const now = Date.now();
			if (pooled.activeTurn.firstTokenAt === undefined) {
				pooled.activeTurn.firstTokenAt = now;
			}
			if (event.type === 'assistant.thought.delta') {
				if (pooled.activeTurn.thinkingStartedAt === undefined) {
					pooled.activeTurn.thinkingStartedAt = now;
				}
			} else if (
				pooled.activeTurn.thinkingStartedAt !== undefined &&
				pooled.activeTurn.thinkingDurationMs === undefined
			) {
				pooled.activeTurn.thinkingDurationMs = Math.max(
					0,
					now - pooled.activeTurn.thinkingStartedAt
				);
			}
		}

		if (event.type === 'assistant.thought.delta') {
			pooled.deltaBuffer.thoughtDelta += event.delta;
		} else {
			pooled.deltaBuffer.textDelta += event.delta;
		}

		if (!pooled.deltaBuffer.timer) {
			pooled.deltaBuffer.timer = setTimeout(() => {
				this.flushDeltaBuffer(pooled);
			}, HARNESS_CONFIG.DELTA_FLUSH_INTERVAL_MS);
		}
	}

	/** Flushes any coalesced text/thought deltas to `MessageStore` and listeners immediately. */
	private flushDeltaBuffer(pooled: PooledConversationSession): void {
		const buffer = pooled.deltaBuffer;
		if (!buffer) {
			return;
		}
		if (buffer.timer) {
			clearTimeout(buffer.timer);
		}
		pooled.deltaBuffer = undefined;

		const activeTurn = pooled.activeTurn;
		if (buffer.thoughtDelta) {
			logger.debug(
				LOG_SCOPES.HARNESS,
				`[${buffer.harnessId}] Harness -> assistant.thought.delta`,
				() => ({
					sessionId: buffer.sessionId,
					turnId: buffer.turnId,
					delta: buffer.thoughtDelta,
				})
			);
			if (activeTurn?.messageStore && activeTurn.messageId) {
				activeTurn.messageStore.appendMessageDelta(
					activeTurn.messageId,
					'thought',
					buffer.thoughtDelta
				);
			}
			this.eventEmitter.fire({
				conversationId: pooled.conversationId,
				event: {
					type: 'assistant.thought.delta',
					harnessId: buffer.harnessId,
					sessionId: buffer.sessionId,
					turnId: buffer.turnId,
					delta: buffer.thoughtDelta,
				},
			});
		}

		if (buffer.textDelta) {
			logger.debug(
				LOG_SCOPES.HARNESS,
				`[${buffer.harnessId}] Harness -> assistant.text.delta`,
				() => ({
					sessionId: buffer.sessionId,
					turnId: buffer.turnId,
					delta: buffer.textDelta,
				})
			);
			if (activeTurn?.messageStore && activeTurn.messageId) {
				activeTurn.messageStore.appendMessageDelta(
					activeTurn.messageId,
					'text',
					buffer.textDelta
				);
			}
			this.eventEmitter.fire({
				conversationId: pooled.conversationId,
				event: {
					type: 'assistant.text.delta',
					harnessId: buffer.harnessId,
					sessionId: buffer.sessionId,
					turnId: buffer.turnId,
					delta: buffer.textDelta,
				},
			});
		}
	}

	/** Persists the current session binding and history synchronization watermark to `ConversationStore`. */
	private async persistPooledWatermark(pooled: PooledConversationSession): Promise<void> {
		const record: PersistedHarnessSession = {
			harnessId: pooled.harnessId,
			externalSessionId: pooled.sessionInfo.sessionId,
			sessionIdConfirmed: pooled.sessionIdConfirmed,
			workspaceRootsHash: pooled.workspaceRootsHash,
			cwd: pooled.cwd,
			...(pooled.syncedUpToMessageId ? { syncedUpToMessageId: pooled.syncedUpToMessageId } : {}),
			syncedMessageCount: pooled.syncedMessageCount,
			...(pooled.prefixHash ? { prefixHash: pooled.prefixHash } : {}),
			...(pooled.sessionInfo.currentModelId
				? { lastModelId: pooled.sessionInfo.currentModelId }
				: {}),
			...(pooled.sessionInfo.currentModeId
				? { lastModeId: pooled.sessionInfo.currentModeId }
				: {}),
			...(pooled.sessionInfo.currentEffortId
				? { lastEffortId: pooled.sessionInfo.currentEffortId }
				: {}),
			boundAt: pooled.boundAt,
			updatedAt: Date.now(),
		};
		try {
			await this.conversationStore.updateHarnessSessionWatermark(
				pooled.conversationId,
				record
			);
		} catch (error) {
			this.diagnostics.debug(pooled.harnessId, 'Failed to persist session watermark', error);
		}
	}

	/** Converts an internal pooled entry into a read-only {@link ActiveSessionSnapshot}. */
	private toSnapshot(pooled: PooledConversationSession): ActiveSessionSnapshot {
		return {
			conversationId: pooled.conversationId,
			harnessId: pooled.harnessId,
			externalSessionId: pooled.sessionInfo.sessionId,
			capabilities: pooled.capabilities,
			sessionInfo: pooled.sessionInfo,
		};
	}
}
