import * as crypto from 'crypto';
import { watch as fsWatch, type FSWatcher } from 'fs';
import * as fs from 'fs/promises';
import * as path from 'path';
import type * as vscode from 'vscode';
import { LOG_SCOPES, WORKSPACE_STORAGE } from '../constants';
import { logger } from '../utils/logger/logger';
import {
	buildLastMessagePreview,
	isSubstantiveMessage,
	normalizeRecoveredMessages,
	parseConversationIndex,
	parseConversationTranscript,
	sanitizeMessageForDisk,
} from './conversationSerializer';
import {
	DEFAULT_THREAD_TITLE,
	deriveTitleFromMessage,
	sanitizeConversationTitle,
} from './conversationTitle';
import { cloneChatMessage, type ChatMessage } from './messageStore';
import { isValidConversationId } from './storage/pathSecurity';
import type {
	AtomicWriteOptions,
	ConversationChangeEvent,
	ConversationThreadMetadataV2,
	ConversationTitleSource,
	PersistedConversationIndexV2,
	PersistedConversationTranscriptV2,
	PersistedHarnessSession,
	ReadJsonOptions,
	WorkspaceStorageSnapshot,
} from './storage/storageTypes';

/** Persisted multi-turn conversation thread with hydrated messages and v2 metadata. */
export interface ConversationThread {
	id: string;
	title: string;
	titleSource: ConversationTitleSource;
	titleUpdatedAt?: number;
	createdAt: number;
	updatedAt: number;
	/** Count of substantive (`'user' | 'assistant'`) messages only (excludes `'system'` dividers). */
	messageCount: number;
	lastMessagePreview?: string;
	harnessId?: string;
	externalSessionId?: string;
	lastModelId?: string;
	lastModeId?: string;
	lastEffortId?: string;
	harnessSessions?: Record<string, PersistedHarnessSession>;
	distinctHarnessIds?: string[];
	distinctModelIds?: string[];
	tags?: string[];
	pinned: boolean;
	archived: boolean;
	approxBytes?: number;
	lastContextWindow?: { used: number; size: number };
	messages: ChatMessage[];
}

/** Options for creating a new conversation thread. */
export interface CreateConversationOptions {
	title?: string;
	titleSource?: ConversationTitleSource;
	harnessId?: string;
	externalSessionId?: string;
}

/** Patchable thread metadata fields updated when a session connects, renames, or updates options. */
export interface UpdateConversationMetadata {
	title?: string;
	titleSource?: ConversationTitleSource;
	harnessId?: string;
	externalSessionId?: string;
	lastModelId?: string;
	lastModeId?: string;
	lastEffortId?: string;
	harnessSessions?: Record<string, PersistedHarnessSession>;
	lastContextWindow?: { used: number; size: number };
	pinned?: boolean;
	archived?: boolean;
	tags?: string[];
}

/** Minimal `ExtensionContext` slice required by {@link ConversationStore}. */
export interface ConversationMementoContext {
	readonly workspaceState: Pick<vscode.Memento, 'get' | 'update'>;
}

/** Storage backend interface satisfied by {@link WorkspaceStorageService} and pure-Node test doubles. */
export interface ConversationStorageBackend {
	initialize(): Promise<WorkspaceStorageSnapshot>;
	getSnapshot(): WorkspaceStorageSnapshot;
	getConversationsIndexUri(): vscode.Uri | undefined;
	getTranscriptUri(conversationId: string): vscode.Uri | undefined;
	getConversationAttachmentsDirUri(conversationId: string): vscode.Uri | undefined;
	readJson<T>(uri: vscode.Uri, options?: ReadJsonOptions): Promise<T | undefined>;
	writeJsonAtomic(
		uri: vscode.Uri,
		data: unknown,
		options?: AtomicWriteOptions & { pretty?: boolean }
	): Promise<void>;
	withConversationsIndexLock<T>(task: () => Promise<T>): Promise<T>;
	deleteFileIfExists(uri: vscode.Uri): Promise<void>;
	deleteDirectoryIfExists(uri: vscode.Uri): Promise<void>;
	flush(options?: AtomicWriteOptions): Promise<void>;
}

/** Deep-clones a `ConversationThreadMetadataV2` record. */
function cloneMetadata(meta: ConversationThreadMetadataV2): ConversationThreadMetadataV2 {
	let harnessSessions: Record<string, PersistedHarnessSession> | undefined;
	if (meta.harnessSessions) {
		harnessSessions = {};
		for (const [key, session] of Object.entries(meta.harnessSessions)) {
			harnessSessions[key] = { ...session };
		}
	}
	return {
		...meta,
		...(harnessSessions ? { harnessSessions } : {}),
		...(meta.distinctHarnessIds ? { distinctHarnessIds: [...meta.distinctHarnessIds] } : {}),
		...(meta.distinctModelIds ? { distinctModelIds: [...meta.distinctModelIds] } : {}),
		...(meta.tags ? { tags: [...meta.tags] } : {}),
	};
}

/**
 * Lightweight VS Code-compatible event emitter with zero runtime `vscode` dependency
 * so `ConversationStore` can be exercised directly in pure-Node Mocha unit tests.
 */
class SimpleEventEmitter<T> {
	private readonly listeners = new Set<(event: T) => unknown>();

	/** Subscribes a listener and returns a VS Code-compatible disposable. */
	public readonly event: vscode.Event<T> = (
		listener: (e: T) => unknown,
		thisArgs?: unknown,
		disposables?: vscode.Disposable[]
	): vscode.Disposable => {
		const bound = thisArgs !== undefined ? listener.bind(thisArgs) : listener;
		this.listeners.add(bound);
		const disposable: vscode.Disposable = {
			dispose: () => {
				this.listeners.delete(bound);
			},
		};
		if (disposables) {
			disposables.push(disposable);
		}
		return disposable;
	};

	/** Dispatches an event to all registered listeners. */
	public fire(event: T): void {
		for (const listener of [...this.listeners]) {
			try {
				listener(event);
			} catch {
				// Isolate listener errors from store state mutations.
			}
		}
	}

	/** Removes all listeners. */
	public dispose(): void {
		this.listeners.clear();
	}
}

/**
 * Durable v2 multi-thread conversation store backed by {@link WorkspaceStorageService}.
 *
 * - Single-flight `initialize()` awaits `storageService.initialize()` and reads ONLY the
 *   disk-authoritative `conversations/index.json` (migrating legacy v1 `workspaceState` data).
 * - Per-thread transcripts (`conversations/<id>.json`) load lazily on demand with crash
 *   recovery (`'streaming' -> 'interrupted'`) and corrupt-file quarantine.
 * - Coalesced per-thread atomic writes with `checkpointMessage()` skipping `index.json`
 *   to prevent 2 s write amplification, tombstoned deletes, and `shutdownMode` flushing.
 */
export class ConversationStore {
	private readonly context: ConversationMementoContext;
	private readonly storageService: ConversationStorageBackend;
	private readonly threadMeta = new Map<string, ConversationThreadMetadataV2>();
	private readonly loadedMessages = new Map<string, ChatMessage[]>();
	private readonly loadingPromises = new Map<string, Promise<ChatMessage[]>>();
	private readonly lastContextWindowByThread = new Map<string, { used: number; size: number }>();
	private readonly tombstonedThreadIds = new Set<string>();

	private readonly threadWriteQueues = new Map<string, Promise<void>>();
	private readonly pendingThreadWrites = new Set<string>();
	private indexWriteQueue: Promise<void> = Promise.resolve();
	private pendingIndexWrite = false;
	private indexRevision = 0;

	private readonly changeEmitter = new SimpleEventEmitter<ConversationChangeEvent>();
	private activeThreadId: string | undefined;
	private initPromise: Promise<void> | undefined;
	private shutdownMode = false;
	private disposed = false;
	private indexWatcher: FSWatcher | undefined;
	private indexWatchDebounceTimer: ReturnType<typeof setTimeout> | undefined;
	private orphanGcTimer: ReturnType<typeof setTimeout> | undefined;

	/** Fires whenever threads are created, updated, renamed, switched, deleted, or reloaded. */
	public readonly onDidChange: vscode.Event<ConversationChangeEvent> = this.changeEmitter.event;

	/** Creates a workspace-scoped conversation store bound to the extension context and storage service. */
	public constructor(
		context: ConversationMementoContext,
		storageService: ConversationStorageBackend
	) {
		this.context = context;
		this.storageService = storageService;
	}

	/**
	 * Single-flight async initialization: awaits `storageService.initialize()`, loads
	 * disk-authoritative `conversations/index.json` (or migrates legacy v1 `workspaceState`),
	 * and restores `activeThreadId` without eagerly reading every transcript file.
	 */
	public initialize(): Promise<void> {
		if (!this.initPromise) {
			this.initPromise = this.performInitialize().catch((error) => {
				this.initPromise = undefined;
				throw error;
			});
		}
		return this.initPromise;
	}

	/** Creates a new conversation thread, makes it active, and persists both transcript and index. */
	public async createThread(
		options?: CreateConversationOptions
	): Promise<ConversationThread> {
		await this.initialize();
		const now = Date.now();
		const id = crypto.randomUUID().toLowerCase();
		const rawTitle = options?.title ? sanitizeConversationTitle(options.title) : '';
		const title = rawTitle || DEFAULT_THREAD_TITLE;
		const titleSource: ConversationTitleSource =
			options?.titleSource ?? (rawTitle && rawTitle !== DEFAULT_THREAD_TITLE ? 'manual' : 'default');

		const meta: ConversationThreadMetadataV2 = {
			id,
			title,
			titleSource,
			...(titleSource !== 'default' ? { titleUpdatedAt: now } : {}),
			createdAt: now,
			updatedAt: now,
			messageCount: 0,
			pinned: false,
			archived: false,
			...(options?.harnessId ? { harnessId: options.harnessId } : {}),
			...(options?.externalSessionId ? { externalSessionId: options.externalSessionId } : {}),
		};

		this.tombstonedThreadIds.delete(id);
		this.threadMeta.set(id, meta);
		this.loadedMessages.set(id, []);
		this.activeThreadId = id;

		await this.scheduleThreadPersist(id);
		await this.scheduleIndexPersist();
		this.changeEmitter.fire({ kind: 'created', conversationId: id });
		return this.buildThreadSnapshot(meta, []);
	}

	/** Returns the active conversation thread snapshot synchronously (messages may be empty if not yet loaded). */
	public getActiveThread(): ConversationThread | undefined {
		if (!this.activeThreadId) {
			return undefined;
		}
		return this.getThread(this.activeThreadId);
	}

	/** Returns the active thread ID synchronously, or `undefined` if none is selected. */
	public getActiveThreadId(): string | undefined {
		return this.activeThreadId;
	}

	/**
	 * Lazily loads and returns a thread's full transcript (performing v1->v2 migration and
	 * crash recovery if needed), or returns `undefined` if the thread does not exist.
	 */
	public async loadThread(threadId: string): Promise<ConversationThread | undefined> {
		await this.initialize();
		const meta = this.threadMeta.get(threadId);
		if (!meta || this.tombstonedThreadIds.has(threadId)) {
			return undefined;
		}
		const messages = await this.ensureThreadMessagesLoaded(threadId);
		return this.buildThreadSnapshot(meta, messages);
	}

	/** Returns the hydrated active thread, or creates a fresh one if no thread is active yet. */
	public async getOrCreateActiveThread(
		defaultHarnessId?: string
	): Promise<ConversationThread> {
		await this.initialize();
		if (this.activeThreadId && this.threadMeta.has(this.activeThreadId)) {
			const loaded = await this.loadThread(this.activeThreadId);
			if (loaded) {
				return loaded;
			}
		}
		return this.createThread({ harnessId: defaultHarnessId });
	}

	/** Looks up a conversation thread synchronously (with cached messages if already loaded). */
	public getThread(threadId: string): ConversationThread | undefined {
		const meta = this.threadMeta.get(threadId);
		if (!meta) {
			return undefined;
		}
		const messages = this.loadedMessages.get(threadId) ?? [];
		return this.buildThreadSnapshot(meta, messages);
	}

	/** Returns lightweight metadata for a thread without triggering disk transcript reads. */
	public getThreadMetadata(threadId: string): ConversationThreadMetadataV2 | undefined {
		const meta = this.threadMeta.get(threadId);
		return meta ? cloneMetadata(meta) : undefined;
	}

	/** Switches the active conversation thread ID, loads its transcript, and persists the selection. */
	public async setActiveThread(
		threadId: string
	): Promise<ConversationThread | undefined> {
		await this.initialize();
		const meta = this.threadMeta.get(threadId);
		if (!meta || this.tombstonedThreadIds.has(threadId)) {
			return undefined;
		}
		this.activeThreadId = threadId;
		const messages = await this.ensureThreadMessagesLoaded(threadId);
		await this.scheduleIndexPersist();
		this.changeEmitter.fire({ kind: 'activeChanged', conversationId: threadId });
		return this.buildThreadSnapshot(meta, messages);
	}

	/** Lists thread metadata (plus cached messages if loaded), pinned first then most recently updated. */
	public listThreads(options?: {
		includeArchived?: boolean;
	}): readonly ConversationThread[] {
		const includeArchived = options?.includeArchived ?? false;
		return [...this.threadMeta.values()]
			.filter((meta) => includeArchived || !meta.archived)
			.sort((a, b) => {
				if (a.pinned !== b.pinned) {
					return a.pinned ? -1 : 1;
				}
				return b.updatedAt - a.updatedAt;
			})
			.map((meta) => this.buildThreadSnapshot(meta, this.loadedMessages.get(meta.id) ?? []));
	}

	/** Lists lightweight metadata records only, ordered by pinned status then `updatedAt` descending. */
	public listThreadMetadata(options?: {
		includeArchived?: boolean;
	}): readonly ConversationThreadMetadataV2[] {
		const includeArchived = options?.includeArchived ?? false;
		return [...this.threadMeta.values()]
			.filter((meta) => includeArchived || !meta.archived)
			.sort((a, b) => {
				if (a.pinned !== b.pinned) {
					return a.pinned ? -1 : 1;
				}
				return b.updatedAt - a.updatedAt;
			})
			.map(cloneMetadata);
	}

	/** Updates harness binding, session metadata, title, context window, or pin/archive flags on a thread. */
	public async updateThreadMetadata(
		threadId: string,
		patch: UpdateConversationMetadata
	): Promise<ConversationThread | undefined> {
		await this.initialize();
		const meta = this.threadMeta.get(threadId);
		if (!meta || this.tombstonedThreadIds.has(threadId)) {
			return undefined;
		}
		let renamed = false;
		if (patch.title !== undefined) {
			const nextTitle = sanitizeConversationTitle(patch.title) || DEFAULT_THREAD_TITLE;
			if (nextTitle !== meta.title) {
				renamed = true;
			}
			meta.title = nextTitle;
			meta.titleSource =
				patch.titleSource ?? (nextTitle === DEFAULT_THREAD_TITLE ? 'default' : 'manual');
			meta.titleUpdatedAt = Date.now();
		} else if (patch.titleSource !== undefined) {
			meta.titleSource = patch.titleSource;
		}
		if (patch.harnessId !== undefined) {
			meta.harnessId = patch.harnessId;
			this.recordDistinctValue(meta, 'distinctHarnessIds', patch.harnessId);
		}
		if (patch.externalSessionId !== undefined) {
			meta.externalSessionId = patch.externalSessionId;
		}
		if (patch.lastModelId !== undefined) {
			meta.lastModelId = patch.lastModelId;
			this.recordDistinctValue(meta, 'distinctModelIds', patch.lastModelId);
		}
		if (patch.lastModeId !== undefined) {
			meta.lastModeId = patch.lastModeId;
		}
		if (patch.lastEffortId !== undefined) {
			meta.lastEffortId = patch.lastEffortId;
		}
		if (patch.harnessSessions !== undefined) {
			meta.harnessSessions = {};
			for (const [key, session] of Object.entries(patch.harnessSessions)) {
				meta.harnessSessions[key] = { ...session };
			}
		}
		if (patch.pinned !== undefined) {
			meta.pinned = patch.pinned;
		}
		if (patch.archived !== undefined) {
			meta.archived = patch.archived;
		}
		if (patch.tags !== undefined) {
			meta.tags = [...patch.tags];
		}
		if (patch.lastContextWindow !== undefined) {
			this.lastContextWindowByThread.set(threadId, { ...patch.lastContextWindow });
		}
		const isRenameOnly =
			patch.title !== undefined &&
			patch.harnessId === undefined &&
			patch.externalSessionId === undefined &&
			patch.lastModelId === undefined &&
			patch.lastModeId === undefined &&
			patch.lastEffortId === undefined &&
			patch.harnessSessions === undefined &&
			patch.pinned === undefined &&
			patch.archived === undefined &&
			patch.tags === undefined &&
			patch.lastContextWindow === undefined;
		if (!isRenameOnly) {
			meta.updatedAt = Date.now();
		}

		await this.scheduleIndexPersist();
		if (patch.lastContextWindow !== undefined && this.loadedMessages.has(threadId)) {
			await this.scheduleThreadPersist(threadId);
		}
		this.changeEmitter.fire({
			kind: renamed ? 'renamed' : 'metadataUpdated',
			conversationId: threadId,
		});
		return this.buildThreadSnapshot(meta, this.loadedMessages.get(threadId) ?? []);
	}

	/**
	 * Manually renames a conversation thread with sanitized title text, locks
	 * `titleSource = 'manual'` so auto-derivation cannot overwrite it, and
	 * preserves `updatedAt` so renaming older threads does not scramble recency order.
	 */
	public async renameThread(
		threadId: string,
		rawTitle: string
	): Promise<ConversationThread | undefined> {
		await this.initialize();
		const meta = this.threadMeta.get(threadId);
		if (!meta || this.tombstonedThreadIds.has(threadId)) {
			return undefined;
		}
		const sanitized = sanitizeConversationTitle(rawTitle);
		if (!sanitized) {
			return undefined;
		}
		meta.title = sanitized;
		meta.titleSource = 'manual';
		meta.titleUpdatedAt = Date.now();
		await this.scheduleIndexPersist();
		this.changeEmitter.fire({
			kind: 'renamed',
			conversationId: threadId,
		});
		return this.buildThreadSnapshot(meta, this.loadedMessages.get(threadId) ?? []);
	}

	/**
	 * Atomically upserts a per-harness session binding and history synchronization watermark
	 * on a thread, keeping top-level `externalSessionId` aligned when the harness is active.
	 */
	public async updateHarnessSessionWatermark(
		threadId: string,
		record: PersistedHarnessSession
	): Promise<void> {
		await this.initialize();
		const meta = this.threadMeta.get(threadId);
		if (!meta || this.tombstonedThreadIds.has(threadId)) {
			return;
		}
		const sessions: Record<string, PersistedHarnessSession> = {
			...(meta.harnessSessions ?? {}),
			[record.harnessId]: { ...record },
		};
		meta.harnessSessions = sessions;
		this.recordDistinctValue(meta, 'distinctHarnessIds', record.harnessId);
		if (record.lastModelId) {
			this.recordDistinctValue(meta, 'distinctModelIds', record.lastModelId);
		}
		if (meta.harnessId === record.harnessId && record.externalSessionId) {
			meta.externalSessionId = record.externalSessionId;
		}
		meta.updatedAt = Date.now();
		await this.scheduleIndexPersist();
		this.changeEmitter.fire({ kind: 'metadataUpdated', conversationId: threadId });
	}

	/**
	 * Removes a single message by ID from a thread's transcript and persists the updated state.
	 * Used when cleaning up no-op trailing system switch dividers.
	 */
	public async removeMessage(threadId: string, messageId: string): Promise<boolean> {
		await this.initialize();
		const meta = this.threadMeta.get(threadId);
		if (!meta || this.tombstonedThreadIds.has(threadId)) {
			return false;
		}
		if (!this.loadedMessages.has(threadId)) {
			await this.loadThread(threadId);
		}
		const messages = this.loadedMessages.get(threadId);
		if (!messages) {
			return false;
		}
		const idx = messages.findIndex((entry) => entry.id === messageId);
		if (idx < 0) {
			return false;
		}
		messages.splice(idx, 1);
		this.updateMetadataFromMessages(meta, messages);
		await this.scheduleThreadPersist(threadId);
		await this.scheduleIndexPersist();
		this.changeEmitter.fire({ kind: 'messagesUpdated', conversationId: threadId });
		return true;
	}

	/** Replaces all messages on a thread and flushes the updated transcript and index to storage. */
	public async saveMessages(
		threadId: string,
		messages: readonly ChatMessage[]
	): Promise<void> {
		await this.initialize();
		const meta = this.threadMeta.get(threadId);
		if (!meta || this.tombstonedThreadIds.has(threadId)) {
			return;
		}
		const cloned = messages.map(cloneChatMessage);
		this.loadedMessages.set(threadId, cloned);
		this.updateMetadataFromMessages(meta, cloned);
		await this.scheduleThreadPersist(threadId);
		await this.scheduleIndexPersist();
		this.changeEmitter.fire({ kind: 'messagesUpdated', conversationId: threadId });
	}

	/**
	 * Inserts or updates a single message in a thread and persists both the transcript and index.
	 * Always awaits `initialize()` and `loadThread(threadId)` first so pre-hydration writes
	 * can never overwrite an existing transcript on disk.
	 */
	public async upsertMessage(threadId: string, message: ChatMessage): Promise<void> {
		await this.initialize();
		const meta = this.threadMeta.get(threadId);
		if (!meta || this.tombstonedThreadIds.has(threadId)) {
			return;
		}
		const messages = await this.ensureThreadMessagesLoaded(threadId);
		if (this.tombstonedThreadIds.has(threadId) || !this.threadMeta.has(threadId)) {
			return;
		}
		const copy = cloneChatMessage(message);
		const existingIndex = messages.findIndex((item) => item.id === copy.id);
		if (existingIndex >= 0) {
			messages[existingIndex] = copy;
		} else {
			messages.push(copy);
		}
		this.updateMetadataFromMessages(meta, messages);
		await this.scheduleThreadPersist(threadId);
		await this.scheduleIndexPersist();
		this.changeEmitter.fire({ kind: 'messagesUpdated', conversationId: threadId });
	}

	/**
	 * Durable mid-stream checkpoint: updates the in-memory message snapshot and atomically writes
	 * ONLY `conversations/<id>.json` — intentionally skipping `index.json` and `workspaceState`
	 * to eliminate 2 s index write amplification.
	 */
	public async checkpointMessage(threadId: string, message: ChatMessage): Promise<void> {
		await this.initialize();
		const meta = this.threadMeta.get(threadId);
		if (!meta || this.tombstonedThreadIds.has(threadId)) {
			return;
		}
		const messages = await this.ensureThreadMessagesLoaded(threadId);
		if (this.tombstonedThreadIds.has(threadId) || !this.threadMeta.has(threadId)) {
			return;
		}
		const copy = cloneChatMessage(message);
		const existingIndex = messages.findIndex((item) => item.id === copy.id);
		if (existingIndex >= 0) {
			messages[existingIndex] = copy;
		} else {
			messages.push(copy);
		}
		meta.updatedAt = Date.now();
		await this.scheduleThreadPersist(threadId);
	}

	/**
	 * Deletes a conversation thread from memory, disk storage (`<id>.json` and `attachments/<id>/`),
	 * and `conversations/index.json`, tombstoning its ID first to block zombie write resurrection.
	 */
	public async deleteThread(threadId: string): Promise<boolean> {
		await this.initialize();
		if (!this.threadMeta.has(threadId)) {
			return false;
		}
		this.tombstonedThreadIds.add(threadId);
		this.threadMeta.delete(threadId);
		this.loadedMessages.delete(threadId);
		this.loadingPromises.delete(threadId);
		this.lastContextWindowByThread.delete(threadId);

		if (this.activeThreadId === threadId) {
			this.activeThreadId = undefined;
		}

		// Wait for any in-flight write queue for this thread to settle before unlinking.
		const pendingQueue = this.threadWriteQueues.get(threadId);
		if (pendingQueue) {
			await pendingQueue.catch(() => undefined);
		}

		const transcriptUri = isValidConversationId(threadId)
			? this.storageService.getTranscriptUri(threadId)
			: undefined;
		if (transcriptUri) {
			await this.storageService.deleteFileIfExists(transcriptUri).catch(() => undefined);
		}
		const attachmentsDirUri = isValidConversationId(threadId)
			? this.storageService.getConversationAttachmentsDirUri(threadId)
			: undefined;
		if (attachmentsDirUri) {
			await this.storageService.deleteDirectoryIfExists(attachmentsDirUri).catch(() => undefined);
		}

		await this.scheduleIndexPersist();
		this.changeEmitter.fire({ kind: 'deleted', conversationId: threadId });
		return true;
	}

	/**
	 * Drains all pending coalesced per-thread and index write queues cleanly.
	 * When `options.shutdownMode` is `true`, uses the bounded 2-retry shutdown budget.
	 */
	public async flush(options: AtomicWriteOptions = {}): Promise<void> {
		if (options.shutdownMode) {
			this.shutdownMode = true;
		}
		// Loop until no newly coalesced tail writes remain.
		for (let pass = 0; pass < 5; pass++) {
			const pending: Promise<unknown>[] = [
				...this.threadWriteQueues.values(),
				this.indexWriteQueue,
			];
			await Promise.allSettled(pending);
			if (this.pendingThreadWrites.size === 0 && !this.pendingIndexWrite) {
				break;
			}
		}
		await this.storageService.flush({ shutdownMode: this.shutdownMode });
	}

	/** Disposes internal event listeners, cross-window watchers, and scheduled GC timers. */
	public dispose(): void {
		this.disposed = true;
		if (this.indexWatchDebounceTimer) {
			clearTimeout(this.indexWatchDebounceTimer);
			this.indexWatchDebounceTimer = undefined;
		}
		if (this.orphanGcTimer) {
			clearTimeout(this.orphanGcTimer);
			this.orphanGcTimer = undefined;
		}
		if (this.indexWatcher) {
			try {
				this.indexWatcher.close();
			} catch {
				// Best-effort close.
			}
			this.indexWatcher = undefined;
		}
		this.changeEmitter.dispose();
	}

	/**
	 * Sweeps orphaned `<id>.json` transcripts and `attachments/<id>/` directories that are
	 * absent from a fresh disk read of `conversations/index.json` and older than the 24-hour
	 * multi-window grace period (`ORPHAN_GC_GRACE_MS`).
	 */
	public async runOrphanGc(options?: {
		nowMs?: number;
		graceMs?: number;
	}): Promise<{ removedTranscripts: number; removedAttachmentDirs: number }> {
		if (this.disposed || this.shutdownMode) {
			return { removedTranscripts: 0, removedAttachmentDirs: 0 };
		}
		const indexUri = this.storageService.getConversationsIndexUri();
		if (!indexUri || indexUri.scheme !== 'file') {
			return { removedTranscripts: 0, removedAttachmentDirs: 0 };
		}

		// Always re-read fresh disk index.json before deleting anything (multi-window safety).
		const diskIndex = await this.readDiskIndex(indexUri, this.activeThreadId);
		if (!diskIndex) {
			return { removedTranscripts: 0, removedAttachmentDirs: 0 };
		}

		const knownIds = new Set<string>();
		for (const thread of diskIndex.threads) {
			knownIds.add(thread.id);
		}
		for (const id of this.threadMeta.keys()) {
			knownIds.add(id);
		}
		for (const id of this.loadedMessages.keys()) {
			knownIds.add(id);
		}
		for (const id of this.pendingThreadWrites) {
			knownIds.add(id);
		}

		const nowMs = options?.nowMs ?? Date.now();
		const graceMs = options?.graceMs ?? WORKSPACE_STORAGE.LIMITS.ORPHAN_GC_GRACE_MS;
		const cutoffMs = nowMs - graceMs;

		let removedTranscripts = 0;
		let removedAttachmentDirs = 0;

		const conversationsDir = path.dirname(indexUri.fsPath);
		try {
			const entries = await fs.readdir(conversationsDir, { withFileTypes: true });
			for (const entry of entries) {
				if (!entry.isFile() || !entry.name.endsWith('.json')) {
					continue;
				}
				if (entry.name === WORKSPACE_STORAGE.CONVERSATIONS_INDEX_FILE) {
					continue;
				}
				const candidateId = entry.name.slice(0, -'.json'.length);
				if (!isValidConversationId(candidateId) || knownIds.has(candidateId)) {
					continue;
				}
				const fullPath = path.join(conversationsDir, entry.name);
				try {
					const stat = await fs.stat(fullPath);
					if (stat.mtimeMs < cutoffMs) {
						const transcriptUri = this.storageService.getTranscriptUri(candidateId);
						if (transcriptUri) {
							await this.storageService.deleteFileIfExists(transcriptUri);
							removedTranscripts += 1;
						}
					}
				} catch {
					// Ignore race with concurrent deletion.
				}
			}
		} catch {
			// Conversations directory may not exist yet.
		}

		const attachmentsRoot = this.storageService.getSnapshot().attachmentsRootUri;
		if (attachmentsRoot && attachmentsRoot.scheme === 'file') {
			try {
				const entries = await fs.readdir(attachmentsRoot.fsPath, { withFileTypes: true });
				for (const entry of entries) {
					if (!entry.isDirectory()) {
						continue;
					}
					if (entry.name === WORKSPACE_STORAGE.STAGING_SUBDIR) {
						continue;
					}
					if (!isValidConversationId(entry.name) || knownIds.has(entry.name)) {
						continue;
					}
					const fullDir = path.join(attachmentsRoot.fsPath, entry.name);
					try {
						const stat = await fs.stat(fullDir);
						if (stat.mtimeMs < cutoffMs) {
							const dirUri = this.storageService.getConversationAttachmentsDirUri(entry.name);
							if (dirUri) {
								await this.storageService.deleteDirectoryIfExists(dirUri);
								removedAttachmentDirs += 1;
							}
						}
					} catch {
						// Ignore race with concurrent deletion.
					}
				}
			} catch {
				// Attachments directory may not exist yet.
			}
		}

		if (removedTranscripts > 0 || removedAttachmentDirs > 0) {
			logger.info(LOG_SCOPES.CONVERSATION_STORE, 'Orphan GC sweep completed', () => ({
				removedTranscripts,
				removedAttachmentDirs,
			}));
		}

		return { removedTranscripts, removedAttachmentDirs };
	}

	/** Reloads `conversations/index.json` when a sibling VS Code window writes a newer revision. */
	public async reloadIndexFromDisk(): Promise<boolean> {
		if (this.disposed || this.shutdownMode) {
			return false;
		}
		const indexUri = this.storageService.getConversationsIndexUri();
		if (!indexUri) {
			return false;
		}
		const diskIndex = await this.readDiskIndex(indexUri, this.activeThreadId);
		if (!diskIndex || diskIndex.revision <= this.indexRevision) {
			return false;
		}

		this.indexRevision = diskIndex.revision;
		const diskIds = new Set<string>();
		for (const meta of diskIndex.threads) {
			if (this.tombstonedThreadIds.has(meta.id)) {
				continue;
			}
			diskIds.add(meta.id);
			const existing = this.threadMeta.get(meta.id);
			const loaded = this.loadedMessages.get(meta.id);
			const hasStreaming = Boolean(loaded?.some((m) => m.status === 'streaming'));
			if (existing && hasStreaming) {
				// Preserve local in-flight turn counters while accepting external title/pin updates.
				this.threadMeta.set(meta.id, {
					...meta,
					updatedAt: Math.max(meta.updatedAt, existing.updatedAt),
					messageCount: Math.max(meta.messageCount, existing.messageCount),
				});
			} else {
				this.threadMeta.set(meta.id, meta);
			}
		}

		for (const existingId of [...this.threadMeta.keys()]) {
			if (diskIds.has(existingId) || this.pendingThreadWrites.has(existingId)) {
				continue;
			}
			const loaded = this.loadedMessages.get(existingId);
			const hasStreaming = Boolean(loaded?.some((m) => m.status === 'streaming'));
			if (!hasStreaming) {
				this.threadMeta.delete(existingId);
				this.loadedMessages.delete(existingId);
				this.lastContextWindowByThread.delete(existingId);
			}
		}

		if (this.activeThreadId && !this.threadMeta.has(this.activeThreadId)) {
			this.activeThreadId = this.listThreadMetadata({ includeArchived: false })[0]?.id;
		}

		this.changeEmitter.fire({ kind: 'reloaded' });
		return true;
	}

	/** Starts a non-blocking directory watcher for cross-window `conversations/index.json` updates. */
	private startIndexWatcher(indexUri: vscode.Uri | undefined): void {
		if (this.disposed || this.indexWatcher || !indexUri || indexUri.scheme !== 'file') {
			return;
		}
		const dirPath = path.dirname(indexUri.fsPath);
		try {
			this.indexWatcher = fsWatch(dirPath, { persistent: false }, (_eventType, filename) => {
				if (this.disposed || this.shutdownMode) {
					return;
				}
				if (
					filename &&
					String(filename) !== WORKSPACE_STORAGE.CONVERSATIONS_INDEX_FILE
				) {
					return;
				}
				if (this.indexWatchDebounceTimer) {
					clearTimeout(this.indexWatchDebounceTimer);
				}
				this.indexWatchDebounceTimer = setTimeout(() => {
					this.indexWatchDebounceTimer = undefined;
					void this.reloadIndexFromDisk();
				}, 250);
				if (typeof this.indexWatchDebounceTimer.unref === 'function') {
					this.indexWatchDebounceTimer.unref();
				}
			});
			this.indexWatcher.on('error', () => {
				// Best-effort watcher; ignore OS watch errors.
			});
		} catch {
			// Directory may not exist yet or platform may disallow fs.watch.
		}
	}

	/** Performs one-time startup loading of `conversations/index.json` and v1->v2 migration. */
	private async performInitialize(): Promise<void> {
		await this.storageService.initialize();
		const savedActivePointer = this.context.workspaceState.get<string>(
			WORKSPACE_STORAGE.STATE_KEYS.ACTIVE_CONVERSATION_ID
		);

		const indexUri = this.storageService.getConversationsIndexUri();
		let parsedIndex = await this.readDiskIndex(indexUri, savedActivePointer);
		let needsDiskWrite = false;
		let legacyInlineByThread: Map<string, ChatMessage[]> | undefined;

		if (!parsedIndex) {
			const migrationVersion =
				this.context.workspaceState.get<number>(
					WORKSPACE_STORAGE.STATE_KEYS.MIGRATION_VERSION
				) ?? 0;
			const legacyRaw = this.context.workspaceState.get<unknown>(
				WORKSPACE_STORAGE.STATE_KEYS.LEGACY_CONVERSATIONS_INDEX
			);
			if (migrationVersion < WORKSPACE_STORAGE.SCHEMA_VERSION && legacyRaw !== undefined) {
				const migrated = parseConversationIndex(legacyRaw, savedActivePointer);
				if (migrated.ok) {
					parsedIndex = migrated.index;
					legacyInlineByThread = migrated.legacyInlineMessagesByThreadId;
					needsDiskWrite = true;
				}
			}
		}

		// Preserve any threads created in memory before initialize() completed.
		const preInitThreads = new Map(this.threadMeta);
		if (parsedIndex) {
			this.indexRevision = parsedIndex.revision;
			for (const meta of parsedIndex.threads) {
				if (!this.tombstonedThreadIds.has(meta.id) && !preInitThreads.has(meta.id)) {
					this.threadMeta.set(meta.id, meta);
				}
			}
		}

		// Hydrate any legacy inline messages into disk transcripts before clearing workspaceState.
		if (legacyInlineByThread && legacyInlineByThread.size > 0) {
			for (const [threadId, msgs] of legacyInlineByThread.entries()) {
				if (!this.loadedMessages.has(threadId)) {
					this.loadedMessages.set(threadId, msgs);
				}
				await this.scheduleThreadPersist(threadId);
			}
		}

		// Resolve activeThreadId: pre-init > disk index > workspaceState pointer > most recent non-archived.
		const candidateActive =
			this.activeThreadId ?? parsedIndex?.activeConversationId ?? savedActivePointer;
		if (candidateActive && this.threadMeta.has(candidateActive)) {
			this.activeThreadId = candidateActive;
		} else {
			const latest = this.listThreadMetadata({ includeArchived: false })[0];
			this.activeThreadId = latest?.id;
		}

		if (needsDiskWrite) {
			await this.scheduleIndexPersist();
			try {
				await this.context.workspaceState.update(
					WORKSPACE_STORAGE.STATE_KEYS.LEGACY_CONVERSATIONS_INDEX,
					undefined
				);
				await this.context.workspaceState.update(
					WORKSPACE_STORAGE.STATE_KEYS.MIGRATION_VERSION,
					WORKSPACE_STORAGE.SCHEMA_VERSION
				);
			} catch (error) {
				logger.warn(
					LOG_SCOPES.CONVERSATION_STORE,
					'Failed to clear legacy workspaceState index after v1->v2 migration',
					() => ({ error: error instanceof Error ? error.message : String(error) })
				);
			}
		}

		logger.info(LOG_SCOPES.CONVERSATION_STORE, 'Initialized ConversationStore v2', () => ({
			threadCount: this.threadMeta.size,
			activeThreadId: this.activeThreadId,
			migratedFromV1: needsDiskWrite,
			storageMode: this.storageService.getSnapshot().storageMode,
		}));

		this.startIndexWatcher(indexUri);
		if (!this.disposed && !this.shutdownMode) {
			this.orphanGcTimer = setTimeout(() => {
				this.orphanGcTimer = undefined;
				void this.runOrphanGc();
			}, 10_000);
			if (typeof this.orphanGcTimer.unref === 'function') {
				this.orphanGcTimer.unref();
			}
		}
	}

	/** Reads `conversations/index.json` (falling back to `.bak` on corruption) under the advisory lock. */
	private async readDiskIndex(
		indexUri: vscode.Uri | undefined,
		fallbackActiveId?: string
	): Promise<PersistedConversationIndexV2 | undefined> {
		if (!indexUri) {
			return undefined;
		}
		return this.storageService.withConversationsIndexLock(async () => {
			const primaryRaw = await this.storageService
				.readJson<unknown>(indexUri, { quarantineOnCorrupt: true })
				.catch(() => undefined);
			if (primaryRaw !== undefined) {
				const parsed = parseConversationIndex(primaryRaw, fallbackActiveId);
				if (parsed.ok) {
					return parsed.index;
				}
			}

			// Fallback to single `.bak` copy for index.json only.
			if (indexUri.scheme === 'file') {
				try {
					const bakRaw = await fs.readFile(`${indexUri.fsPath}.bak`, 'utf8');
					const parsed = parseConversationIndex(JSON.parse(bakRaw), fallbackActiveId);
					if (parsed.ok) {
						logger.warn(
							LOG_SCOPES.CONVERSATION_STORE,
							'Recovered conversations/index.json from .bak backup'
						);
						return parsed.index;
					}
				} catch {
					// No valid backup available.
				}
			}
			return undefined;
		});
	}

	/** Deduplicated lazy transcript loader with v1->v2 migration and crash recovery. */
	private ensureThreadMessagesLoaded(threadId: string): Promise<ChatMessage[]> {
		const cached = this.loadedMessages.get(threadId);
		if (cached) {
			return Promise.resolve(cached);
		}
		const inFlight = this.loadingPromises.get(threadId);
		if (inFlight) {
			return inFlight;
		}
		const loadPromise = this.loadThreadMessagesFromDisk(threadId).finally(() => {
			this.loadingPromises.delete(threadId);
		});
		this.loadingPromises.set(threadId, loadPromise);
		return loadPromise;
	}

	/** Reads `<storageRoot>/conversations/<id>.json`, migrates v1->v2, and normalizes streaming crashes. */
	private async loadThreadMessagesFromDisk(threadId: string): Promise<ChatMessage[]> {
		const meta = this.threadMeta.get(threadId);
		const uri = isValidConversationId(threadId)
			? this.storageService.getTranscriptUri(threadId)
			: undefined;
		if (!uri) {
			const empty: ChatMessage[] = [];
			this.loadedMessages.set(threadId, empty);
			return empty;
		}

		let raw: unknown;
		try {
			raw = await this.storageService.readJson<unknown>(uri, { quarantineOnCorrupt: true });
		} catch (error) {
			logger.warn(LOG_SCOPES.CONVERSATION_STORE, 'Failed to read thread transcript', () => ({
				threadId,
				error: error instanceof Error ? error.message : String(error),
			}));
			raw = undefined;
		}

		if (raw === undefined) {
			const empty: ChatMessage[] = [];
			this.loadedMessages.set(threadId, empty);
			return empty;
		}

		const workspaceRootsHash = this.storageService.getSnapshot().workspaceRootsHash;
		const parsed = parseConversationTranscript(raw, threadId, workspaceRootsHash);
		if (!parsed.ok) {
			logger.warn(LOG_SCOPES.CONVERSATION_STORE, 'Invalid thread transcript schema; resetting to empty', () => ({
				threadId,
				reason: parsed.reason,
			}));
			const empty: ChatMessage[] = [];
			this.loadedMessages.set(threadId, empty);
			return empty;
		}

		if (parsed.transcript.lastContextWindow) {
			this.lastContextWindowByThread.set(threadId, { ...parsed.transcript.lastContextWindow });
		}

		const fallbackTs = meta?.updatedAt ?? parsed.transcript.updatedAt;
		const { messages, recoveredCount } = normalizeRecoveredMessages(
			parsed.transcript.messages,
			fallbackTs
		);
		this.loadedMessages.set(threadId, messages);

		if (meta) {
			const substantiveCount = messages.filter(isSubstantiveMessage).length;
			if (meta.messageCount !== substantiveCount) {
				meta.messageCount = substantiveCount;
			}
			const preview = buildLastMessagePreview(messages);
			if (preview !== undefined && meta.lastMessagePreview !== preview) {
				meta.lastMessagePreview = preview;
			}
		}

		if ((parsed.migrated || recoveredCount > 0) && !parsed.readOnlyNewerSchema) {
			logger.info(LOG_SCOPES.CONVERSATION_STORE, 'Persisting migrated/recovered transcript', () => ({
				threadId,
				migrated: parsed.migrated,
				recoveredCount,
			}));
			void this.scheduleThreadPersist(threadId);
		}

		return messages;
	}

	/** Coalesced per-thread atomic write queue writing `<storageRoot>/conversations/<id>.json`. */
	private scheduleThreadPersist(threadId: string): Promise<void> {
		if (this.tombstonedThreadIds.has(threadId)) {
			return Promise.resolve();
		}
		if (this.pendingThreadWrites.has(threadId)) {
			return this.threadWriteQueues.get(threadId) ?? Promise.resolve();
		}

		this.pendingThreadWrites.add(threadId);
		const prev = this.threadWriteQueues.get(threadId) ?? Promise.resolve();
		const next = prev
			.catch(() => undefined)
			.then(async () => {
				this.pendingThreadWrites.delete(threadId);
				if (this.tombstonedThreadIds.has(threadId)) {
					return;
				}
				const meta = this.threadMeta.get(threadId);
				const messages = this.loadedMessages.get(threadId);
				if (!meta || !messages) {
					return;
				}
				const uri = isValidConversationId(threadId)
					? this.storageService.getTranscriptUri(threadId)
					: undefined;
				if (!uri) {
					return;
				}
				const sanitizedMessages = messages.map(sanitizeMessageForDisk);
				const lastContextWindow = this.lastContextWindowByThread.get(threadId);
				const payload: PersistedConversationTranscriptV2 = {
					schemaVersion: WORKSPACE_STORAGE.SCHEMA_VERSION,
					conversationId: threadId,
					workspaceRootsHash: this.storageService.getSnapshot().workspaceRootsHash,
					createdAt: meta.createdAt,
					updatedAt: meta.updatedAt,
					savedAt: Date.now(),
					...(lastContextWindow ? { lastContextWindow: { ...lastContextWindow } } : {}),
					messages: sanitizedMessages,
				};
				try {
					await this.storageService.writeJsonAtomic(uri, payload, {
						shutdownMode: this.shutdownMode,
					});
				} catch (error) {
					logger.warn(
						LOG_SCOPES.CONVERSATION_STORE,
						'Failed to write thread transcript file',
						() => ({
							threadId,
							error: error instanceof Error ? error.message : String(error),
						})
					);
				}
			});

		this.threadWriteQueues.set(threadId, next);
		void next.finally(() => {
			if (this.threadWriteQueues.get(threadId) === next) {
				this.threadWriteQueues.delete(threadId);
			}
		});
		return next;
	}

	/** Coalesced atomic write queue for disk-authoritative `conversations/index.json` + tiny pointer. */
	private scheduleIndexPersist(): Promise<void> {
		if (this.pendingIndexWrite) {
			return this.indexWriteQueue;
		}
		this.pendingIndexWrite = true;
		this.indexWriteQueue = this.indexWriteQueue
			.catch(() => undefined)
			.then(async () => {
				this.pendingIndexWrite = false;
				const indexUri = this.storageService.getConversationsIndexUri();

				if (indexUri) {
					try {
						await this.storageService.withConversationsIndexLock(async () => {
							// Maintain a single rolling `.bak` copy for index.json only (best-effort).
							if (indexUri.scheme === 'file') {
								try {
									await fs.copyFile(indexUri.fsPath, `${indexUri.fsPath}.bak`);
								} catch {
									// Ignore ENOENT on first write.
								}
							}
							this.indexRevision += 1;
							const payload: PersistedConversationIndexV2 = {
								schemaVersion: WORKSPACE_STORAGE.SCHEMA_VERSION,
								revision: this.indexRevision,
								updatedAt: Date.now(),
								...(this.activeThreadId
									? { activeConversationId: this.activeThreadId }
									: {}),
								threads: [...this.threadMeta.values()].map(cloneMetadata),
							};
							await this.storageService.writeJsonAtomic(indexUri, payload, {
								shutdownMode: this.shutdownMode,
							});
						});
					} catch (error) {
						logger.warn(
							LOG_SCOPES.CONVERSATION_STORE,
							'Failed to write conversations/index.json',
							() => ({
								error: error instanceof Error ? error.message : String(error),
							})
						);
					}
				}

				// Keep only the tiny activeConversationId pointer in workspaceState.
				try {
					await this.context.workspaceState.update(
						WORKSPACE_STORAGE.STATE_KEYS.ACTIVE_CONVERSATION_ID,
						this.activeThreadId
					);
				} catch (error) {
					logger.warn(
						LOG_SCOPES.CONVERSATION_STORE,
						'Failed to update activeConversationId pointer in workspaceState',
						() => ({
							error: error instanceof Error ? error.message : String(error),
						})
					);
				}
			});
		return this.indexWriteQueue;
	}

	/** Recomputes `messageCount`, `lastMessagePreview`, auto-title, and distinct harness/model IDs. */
	private updateMetadataFromMessages(
		meta: ConversationThreadMetadataV2,
		messages: readonly ChatMessage[]
	): void {
		meta.messageCount = messages.filter(isSubstantiveMessage).length;
		meta.lastMessagePreview = buildLastMessagePreview(messages);
		if (meta.titleSource === 'default' && meta.title === DEFAULT_THREAD_TITLE) {
			const firstUser = messages.find(
				(msg) => (msg.role ?? 'user') === 'user' && msg.text.trim().length > 0
			);
			if (firstUser) {
				meta.title = deriveTitleFromMessage(firstUser.text);
				meta.titleSource = 'auto';
				meta.titleUpdatedAt = Date.now();
			}
		}
		for (const msg of messages) {
			if (msg.harnessId) {
				this.recordDistinctValue(meta, 'distinctHarnessIds', msg.harnessId);
			}
			if (msg.modelId) {
				this.recordDistinctValue(meta, 'distinctModelIds', msg.modelId);
			}
		}
		meta.updatedAt = Date.now();
	}

	/** Adds `value` to a deduplicated metadata array field if absent. */
	private recordDistinctValue(
		meta: ConversationThreadMetadataV2,
		field: 'distinctHarnessIds' | 'distinctModelIds',
		value: string
	): void {
		if (!value) {
			return;
		}
		const list = meta[field] ?? [];
		if (!list.includes(value)) {
			meta[field] = [...list, value];
		}
	}

	/** Builds a cloned {@link ConversationThread} snapshot from metadata + messages. */
	private buildThreadSnapshot(
		meta: ConversationThreadMetadataV2,
		messages: readonly ChatMessage[]
	): ConversationThread {
		const clonedMeta = cloneMetadata(meta);
		const lastContextWindow = this.lastContextWindowByThread.get(meta.id);
		return {
			...clonedMeta,
			...(lastContextWindow ? { lastContextWindow: { ...lastContextWindow } } : {}),
			messages: messages.map(cloneChatMessage),
		};
	}
}
