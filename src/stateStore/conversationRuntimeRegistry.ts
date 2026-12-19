import { HARNESS_CONFIG, LOG_SCOPES } from '../constants';
import type { HarnessAuthMethod, HarnessId } from '../harness/harnessTypes';
import type {
	AgentQuestionViewModel,
	HarnessConnectionState,
	ToolApprovalViewModel,
	ToolCallViewModel,
} from '../ui/sidePanel/components/promptInput/config';
import { logger } from '../utils/logger/logger';
import { ContextStore } from './context/contextStore';
import type { ConversationThread } from './conversationStore';
import { LineStore } from './lineStore';
import {
	MessageStore,
	type MessageStoreMutationHooks,
	type ToolCallDiff,
} from './messageStore';

/** Runtime activity status of a conversation thread, ordered by UI attention priority. */
export type ConversationActivityStatus =
	| 'idle'
	| 'connecting'
	| 'streaming'
	| 'awaiting_approval'
	| 'awaiting_question'
	| 'error';

/** Deferred harness/model/mode/effort switch queued while a turn is actively streaming. */
export interface QueuedSwitchTarget {
	harnessId?: HarnessId;
	modelId?: string;
	modeId?: string;
	effortId?: string;
}

/** Per-conversation isolated live runtime state owned by the extension host. */
export interface ConversationRuntime {
	readonly conversationId: string;
	readonly messageStore: MessageStore;
	readonly contextStore: ContextStore;
	readonly lineStore: LineStore;
	messagesHydrated: boolean;

	// Per-conversation harness & composer option state
	selectedHarnessId?: HarnessId;
	selectedModelId?: string;
	selectedModeId?: string;
	selectedEffortId?: string;
	previousHarnessId?: HarnessId;
	queuedSwitch?: QueuedSwitchTarget;
	connectionState: HarnessConnectionState;
	authMethods?: HarnessAuthMethod[];
	lastErrorMessage?: string;
	lastContextWindow?: { used: number; size: number };

	// In-flight turn & interactive gate tracking
	activeTurn?: { messageId: string; turnId: string; harnessId: HarnessId };
	lastCompletedTurnMessageId?: string;
	readonly turnToMessageId: Map<string, string>;
	readonly toolCallsById: Map<string, ToolCallViewModel>;
	readonly diffsByToolCallId: Map<string, ToolCallDiff>;
	readonly pendingApprovals: Map<string, { messageId: string; request: ToolApprovalViewModel }>;
	readonly pendingQuestions: Map<string, { messageId: string; request: AgentQuestionViewModel }>;

	// Streaming delta sequence tracking for A -> B -> A deduplication
	readonly lastDeltaSeqByMessageId: Map<string, number>;

	// Per-thread serialized lifecycle queue (switch/send/delete)
	lifecycleQueue: Promise<void>;

	// Background telemetry & LRU bookkeeping
	unreadCompletion: boolean;
	lastAccessedAt: number;
}

/** Factory producing `MessageStoreMutationHooks` scoped to a specific `conversationId`. */
export type ConversationRuntimeHooksFactory = (
	conversationId: string
) => MessageStoreMutationHooks | undefined;

/** Options configuring {@link ConversationRuntimeRegistry}. */
export interface ConversationRuntimeRegistryOptions {
	maxCachedRuntimes?: number;
	createMessageHooks?: ConversationRuntimeHooksFactory;
}

/**
 * Extension-host registry isolating live {@link MessageStore}, {@link ContextStore},
 * {@link LineStore}, harness turn state, tool diffs, pending approvals/questions,
 * and streaming delta sequences per `conversationId`.
 *
 * Keeps at most `maxCachedRuntimes` idle runtimes in memory via LRU eviction while
 * never evicting the active conversation, actively streaming threads, threads with
 * pending interactions, or threads holding unsent attached context.
 */
export class ConversationRuntimeRegistry {
	private readonly runtimes = new Map<string, ConversationRuntime>();
	private readonly maxCachedRuntimes: number;
	private createMessageHooks?: ConversationRuntimeHooksFactory;
	private activeConversationId?: string;

	public constructor(options: ConversationRuntimeRegistryOptions = {}) {
		this.maxCachedRuntimes = Math.max(
			2,
			options.maxCachedRuntimes ?? HARNESS_CONFIG.MAX_CACHED_RUNTIMES
		);
		this.createMessageHooks = options.createMessageHooks;
	}

	/** Updates the currently active conversation ID used to protect it from LRU eviction. */
	public setActiveConversationId(conversationId: string | undefined): void {
		this.activeConversationId = conversationId;
		if (conversationId) {
			const runtime = this.runtimes.get(conversationId);
			if (runtime) {
				runtime.lastAccessedAt = Date.now();
			}
		}
	}

	/** Returns the currently tracked active conversation ID, if any. */
	public getActiveConversationId(): string | undefined {
		return this.activeConversationId;
	}

	/** Registers or replaces the per-thread `MessageStore` persistence hook factory. */
	public setMessageHooksFactory(factory?: ConversationRuntimeHooksFactory): void {
		this.createMessageHooks = factory;
		for (const [conversationId, runtime] of this.runtimes.entries()) {
			runtime.messageStore.setMutationHooks(factory?.(conversationId));
		}
	}

	/** Returns an existing runtime for `conversationId` without creating one. */
	public get(conversationId: string): ConversationRuntime | undefined {
		return this.runtimes.get(conversationId);
	}

	/** Returns the existing runtime for `conversationId` or lazily creates and hooks a fresh one. */
	public getOrCreate(conversationId: string): ConversationRuntime {
		const existing = this.runtimes.get(conversationId);
		if (existing) {
			existing.lastAccessedAt = Date.now();
			return existing;
		}

		const messageStore = new MessageStore();
		if (this.createMessageHooks) {
			messageStore.setMutationHooks(this.createMessageHooks(conversationId));
		}

		const runtime: ConversationRuntime = {
			conversationId,
			messageStore,
			contextStore: new ContextStore(),
			lineStore: new LineStore(),
			messagesHydrated: false,
			connectionState: 'disconnected',
			turnToMessageId: new Map(),
			toolCallsById: new Map(),
			diffsByToolCallId: new Map(),
			pendingApprovals: new Map(),
			pendingQuestions: new Map(),
			lastDeltaSeqByMessageId: new Map(),
			lifecycleQueue: Promise.resolve(),
			unreadCompletion: false,
			lastAccessedAt: Date.now(),
		};

		this.runtimes.set(conversationId, runtime);
		this.pruneIdleRuntimesIfNeeded(conversationId);
		return runtime;
	}

	/**
	 * Populates `runtime.messageStore` and persisted harness metadata from a loaded
	 * {@link ConversationThread} at most once (`messagesHydrated = true`), guaranteeing
	 * an active or background streaming `MessageStore` is never overwritten by disk state.
	 */
	public hydrateMessagesIfNeeded(
		conversationId: string,
		thread: ConversationThread
	): ConversationRuntime {
		const runtime = this.getOrCreate(conversationId);
		if (!runtime.messagesHydrated) {
			runtime.messageStore.replaceMessages(thread.messages);
			runtime.messagesHydrated = true;
			if (!runtime.selectedHarnessId && thread.harnessId) {
				runtime.selectedHarnessId = thread.harnessId as HarnessId;
			}
			if (!runtime.selectedModelId && thread.lastModelId) {
				runtime.selectedModelId = thread.lastModelId;
			}
			if (!runtime.selectedModeId && thread.lastModeId) {
				runtime.selectedModeId = thread.lastModeId;
			}
			if (!runtime.selectedEffortId && thread.lastEffortId) {
				runtime.selectedEffortId = thread.lastEffortId;
			}
			if (!runtime.lastContextWindow && thread.lastContextWindow) {
				runtime.lastContextWindow = { ...thread.lastContextWindow };
			}
		}
		return runtime;
	}

	/** Computes deterministic activity priority status for a conversation thread. */
	public getActivityStatus(conversationId: string): ConversationActivityStatus {
		const runtime = this.runtimes.get(conversationId);
		if (!runtime) {
			return 'idle';
		}
		if (runtime.pendingApprovals.size > 0) {
			return 'awaiting_approval';
		}
		if (runtime.pendingQuestions.size > 0) {
			return 'awaiting_question';
		}
		if (runtime.activeTurn !== undefined) {
			return 'streaming';
		}
		if (runtime.connectionState === 'connecting') {
			return 'connecting';
		}
		if (runtime.connectionState === 'error' || runtime.connectionState === 'auth_required') {
			return 'error';
		}
		return 'idle';
	}

	/** Returns `true` when the thread has any unresolved tool approval or agent question. */
	public hasPendingInteraction(conversationId: string): boolean {
		const runtime = this.runtimes.get(conversationId);
		if (!runtime) {
			return false;
		}
		return runtime.pendingApprovals.size > 0 || runtime.pendingQuestions.size > 0;
	}

	/** Returns `true` when a runtime is idle and safe to evict from the in-memory LRU cache. */
	public isEvictable(
		conversationId: string,
		activeConversationId: string | undefined = this.activeConversationId
	): boolean {
		if (conversationId === activeConversationId) {
			return false;
		}
		const runtime = this.runtimes.get(conversationId);
		if (!runtime) {
			return false;
		}
		return (
			runtime.activeTurn === undefined &&
			runtime.pendingApprovals.size === 0 &&
			runtime.pendingQuestions.size === 0 &&
			runtime.contextStore.getItems().length === 0 &&
			runtime.lineStore.getChunks().length === 0
		);
	}

	/** Increments and returns the monotonic streaming delta sequence number for a message. */
	public nextDeltaSeq(conversationId: string, messageId: string): number {
		const runtime = this.getOrCreate(conversationId);
		const next = (runtime.lastDeltaSeqByMessageId.get(messageId) ?? 0) + 1;
		runtime.lastDeltaSeqByMessageId.set(messageId, next);
		return next;
	}

	/** Returns a plain object snapshot of the latest delta sequence numbers for `syncMessages`. */
	public getSyncedDeltaSeqSnapshot(conversationId: string): Record<string, number> {
		const runtime = this.runtimes.get(conversationId);
		if (!runtime || runtime.lastDeltaSeqByMessageId.size === 0) {
			return {};
		}
		const out: Record<string, number> = {};
		for (const [messageId, seq] of runtime.lastDeltaSeqByMessageId.entries()) {
			out[messageId] = seq;
		}
		return out;
	}

	/** Serializes an async lifecycle operation (`switch`/`send`/`delete`) onto a thread's FIFO mutex. */
	public enqueueLifecycle<T>(conversationId: string, task: () => Promise<T>): Promise<T> {
		const runtime = this.getOrCreate(conversationId);
		const prev = runtime.lifecycleQueue;
		let release: (() => void) | undefined;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		runtime.lifecycleQueue = prev.then(() => gate);

		return prev
			.catch(() => undefined)
			.then(() => task())
			.finally(() => {
				release?.();
			});
	}

	/** Returns all currently cached conversation runtimes. */
	public listAll(): readonly ConversationRuntime[] {
		return [...this.runtimes.values()];
	}

	/** Searches all cached runtimes for the thread owning a given pending approval request ID. */
	public findConversationByApprovalRequestId(requestId: string): string | undefined {
		for (const runtime of this.runtimes.values()) {
			if (runtime.pendingApprovals.has(requestId)) {
				return runtime.conversationId;
			}
		}
		return undefined;
	}

	/** Searches all cached runtimes for the thread owning a given pending question request ID. */
	public findConversationByQuestionRequestId(requestId: string): string | undefined {
		for (const runtime of this.runtimes.values()) {
			if (runtime.pendingQuestions.has(requestId)) {
				return runtime.conversationId;
			}
		}
		return undefined;
	}

	/** Detaches hooks and releases all in-memory maps/stores for a deleted or evicted conversation. */
	public disposeRuntime(conversationId: string): void {
		const runtime = this.runtimes.get(conversationId);
		if (!runtime) {
			return;
		}
		this.runtimes.delete(conversationId);
		runtime.messageStore.setMutationHooks(undefined);
		runtime.messageStore.clearMessages();
		runtime.contextStore.clearItems();
		runtime.lineStore.clearChunks();
		runtime.turnToMessageId.clear();
		runtime.toolCallsById.clear();
		runtime.diffsByToolCallId.clear();
		runtime.pendingApprovals.clear();
		runtime.pendingQuestions.clear();
		runtime.lastDeltaSeqByMessageId.clear();
		runtime.activeTurn = undefined;
		if (this.activeConversationId === conversationId) {
			this.activeConversationId = undefined;
		}
	}

	/** Releases every cached conversation runtime on extension shutdown. */
	public disposeAll(): void {
		for (const conversationId of [...this.runtimes.keys()]) {
			this.disposeRuntime(conversationId);
		}
	}

	/** Evicts oldest idle runtimes when the cache exceeds `maxCachedRuntimes`. */
	private pruneIdleRuntimesIfNeeded(excludeConversationId: string): void {
		while (this.runtimes.size > this.maxCachedRuntimes) {
			let oldest: ConversationRuntime | undefined;
			for (const runtime of this.runtimes.values()) {
				if (runtime.conversationId === excludeConversationId) {
					continue;
				}
				if (!this.isEvictable(runtime.conversationId)) {
					continue;
				}
				if (!oldest || runtime.lastAccessedAt < oldest.lastAccessedAt) {
					oldest = runtime;
				}
			}
			if (!oldest) {
				break;
			}
			logger.debug(LOG_SCOPES.CONVERSATION_RUNTIME, 'Evicting idle conversation runtime', () => ({
				conversationId: oldest?.conversationId,
				cachedCount: this.runtimes.size,
			}));
			this.disposeRuntime(oldest.conversationId);
		}
	}
}
