import type * as vscode from 'vscode';
import { isSubstantiveMessage } from './conversationSerializer';
import type { ConversationStore } from './conversationStore';
import type { ChatMessage } from './messageTypes';
import type {
	ConversationChangeEvent,
	ConversationThreadMetadataV2,
	ConversationTitleSource,
} from './storage/storageTypes';

/** Global RAM ceiling for all indexed message bodies (`24 MB`, P0-16). */
export const MAX_SEARCH_INDEX_BYTES = 24 * 1024 * 1024;

/** Maximum lowercased body characters indexed per thread (`32,000` chars). */
export const MAX_THREAD_INDEX_CHARS = 32_000;

/** Maximum lowercased characters indexed for any single message (`8,000` chars). */
const MAX_MESSAGE_INDEX_CHARS = 8_000;

/** Maximum unique referenced file paths retained per indexed thread. */
const MAX_REFERENCED_FILES_PER_THREAD = 100;

/** Number of transcripts read per event-loop turn during cold build. */
const COLD_BUILD_BATCH_SIZE = 8;

/** Compact per-message index entry storing `lowerText` only for bounded RAM. */
export interface IndexedMessageEntry {
	messageId: string;
	role: 'user' | 'assistant';
	timestamp: number;
	/** Lowercased, whitespace-collapsed message text (original case read lazily on top hits). */
	lowerText: string;
	harnessId?: string;
	modelId?: string;
}

/** Indexed conversation document held in {@link ConversationSearchIndex}. */
export interface IndexedConversationDoc {
	conversationId: string;
	title: string;
	lowerTitle: string;
	titleSource: ConversationTitleSource;
	createdAt: number;
	updatedAt: number;
	pinned: boolean;
	archived: boolean;
	harnessId?: string;
	harnessDisplayName?: string;
	modelId?: string;
	distinctHarnessIds: string[];
	distinctModelIds: string[];
	/** Pre-joined lowercase harness IDs, display names, and model IDs for fast metadata matching. */
	lowerMetaTokens: string;
	referencedFiles: string[];
	lowerReferencedFiles: string;
	messageCount: number;
	lastMessagePreview?: string;
	messages: IndexedMessageEntry[];
	/** Estimated byte footprint of this document's indexed message bodies. */
	estimatedBodyBytes: number;
	/** True if this document's message bodies were evicted to stay under {@link MAX_SEARCH_INDEX_BYTES}. */
	bodiesEvicted: boolean;
}

/** Minimal store contract required by {@link ConversationSearchIndex} (enables pure-Node testing). */
export interface SearchIndexConversationStore {
	readonly onDidChange: vscode.Event<ConversationChangeEvent>;
	initialize(): Promise<void>;
	listThreadMetadata(options?: {
		includeArchived?: boolean;
	}): readonly ConversationThreadMetadataV2[];
	getThreadMetadata(threadId: string): ConversationThreadMetadataV2 | undefined;
	loadThread(threadId: string): Promise<{ messages: ChatMessage[] } | undefined>;
}

/** Configuration options for {@link ConversationSearchIndex}. */
export interface ConversationSearchIndexOptions {
	/**
	 * Injected harness display-name resolver so `src/stateStore/` never imports
	 * `src/harness/` directly (avoiding layer inversion).
	 */
	resolveHarnessDisplayName?: (harnessId: string) => string | undefined;
	/** Optional override of the 24 MB global RAM cap (useful in unit tests). */
	maxTotalBytes?: number;
	/** Optional override of the 32 KB per-thread char cap (useful in unit tests). */
	maxThreadChars?: number;
}

/** Collapses whitespace and lowercases text for fast, allocation-free substring search. */
function normalizeForIndex(text: string, maxChars: number): string {
	const collapsed = text.replace(/\s+/g, ' ').trim();
	if (!collapsed) {
		return '';
	}
	const sliced = collapsed.length > maxChars ? collapsed.slice(0, maxChars) : collapsed;
	return sliced.toLowerCase();
}

/** Collects deduplicated workspace-relative file paths referenced by a thread's messages. */
function collectReferencedFiles(messages: readonly ChatMessage[]): string[] {
	const files = new Set<string>();
	const addPath = (raw?: string): void => {
		if (!raw || files.size >= MAX_REFERENCED_FILES_PER_THREAD) {
			return;
		}
		const trimmed = raw.trim();
		if (trimmed) {
			files.add(trimmed);
		}
	};

	for (const msg of messages) {
		if (!isSubstantiveMessage(msg)) {
			continue;
		}
		if (msg.attachedContext) {
			for (const ref of msg.attachedContext) {
				if (ref.kind === 'file' || ref.kind === 'folder' || ref.kind === 'lines') {
					addPath(ref.relativePath || ref.path);
				} else if (ref.kind === 'image') {
					addPath(ref.displayName);
				}
			}
		}
		if (msg.references) {
			for (const ref of msg.references) {
				addPath(ref.path);
			}
		}
		if (msg.attachedSelections) {
			for (const sel of msg.attachedSelections) {
				addPath(sel.fileName);
			}
		}
		if (msg.toolCalls) {
			for (const tc of msg.toolCalls) {
				if (tc.locations) {
					for (const loc of tc.locations) {
						addPath(loc.path);
					}
				}
			}
		}
		if (files.size >= MAX_REFERENCED_FILES_PER_THREAD) {
			break;
		}
	}

	return [...files];
}

/** Yields to the Node event loop between cold-build batches so extension host stays responsive. */
function yieldEventLoop(): Promise<void> {
	return new Promise((resolve) => {
		setImmediate(resolve);
	});
}

/**
 * Lazily built, incrementally maintained, RAM-bounded extension-host search index
 * over workspace conversations.
 *
 * - Never scans disk during extension activation; cold build runs on first search
 *   in batch-8 chunks with `setImmediate()` yields and `pendingBuild` deduplication.
 * - Guards against concurrent deletions during cold build via `deletedDuringBuild`.
 * - Enforces a strict 24 MB global RAM cap by storing `lowerText` only (`<= 32 KB`/thread)
 *   and evicting oldest thread bodies if total memory exceeds the budget.
 */
export class ConversationSearchIndex implements vscode.Disposable {
	private readonly store: SearchIndexConversationStore;
	private readonly resolveHarnessDisplayName?: (harnessId: string) => string | undefined;
	private readonly maxTotalBytes: number;
	private readonly maxThreadChars: number;
	private readonly docs = new Map<string, IndexedConversationDoc>();
	private readonly deletedDuringBuild = new Set<string>();
	private readonly subscription: vscode.Disposable;

	private built = false;
	private pendingBuild: Promise<void> | undefined;
	private totalEstimatedBytes = 0;

	public constructor(
		store: SearchIndexConversationStore | ConversationStore,
		options?: ConversationSearchIndexOptions
	) {
		this.store = store;
		this.resolveHarnessDisplayName = options?.resolveHarnessDisplayName;
		this.maxTotalBytes = options?.maxTotalBytes ?? MAX_SEARCH_INDEX_BYTES;
		this.maxThreadChars = options?.maxThreadChars ?? MAX_THREAD_INDEX_CHARS;
		this.subscription = this.store.onDidChange((event) => {
			this.handleStoreChange(event);
		});
	}

	/** Ensures the index is built and returns all currently indexed conversation documents. */
	public async getDocuments(): Promise<readonly IndexedConversationDoc[]> {
		await this.ensureBuilt();
		return [...this.docs.values()];
	}

	/** Returns the current estimated byte size of indexed message bodies (for diagnostics/tests). */
	public getEstimatedBodyBytes(): number {
		return this.totalEstimatedBytes;
	}

	/** Clears the index so the next search triggers a clean cold build. */
	public invalidate(): void {
		this.docs.clear();
		this.deletedDuringBuild.clear();
		this.totalEstimatedBytes = 0;
		this.built = false;
		this.pendingBuild = undefined;
	}

	/** Removes a single thread from the index in O(1) and marks it deleted if a cold build is active. */
	public removeThread(conversationId: string): void {
		if (this.pendingBuild) {
			this.deletedDuringBuild.add(conversationId);
		}
		const existing = this.docs.get(conversationId);
		if (existing) {
			this.totalEstimatedBytes = Math.max(
				0,
				this.totalEstimatedBytes - existing.estimatedBodyBytes
			);
			this.docs.delete(conversationId);
		}
	}

	/** Incrementally updates or inserts a single thread document (reusing bodies on metadata-only edits). */
	public async upsertThread(
		conversationId: string,
		metadataOnly = false
	): Promise<void> {
		if (!this.built && !this.pendingBuild) {
			return;
		}
		const meta = this.store.getThreadMetadata(conversationId);
		if (!meta) {
			this.removeThread(conversationId);
			return;
		}

		const existing = this.docs.get(conversationId);
		if (metadataOnly && existing) {
			const updated = this.buildDoc(meta, existing.messages, existing.referencedFiles, existing.bodiesEvicted);
			this.setDoc(updated);
			return;
		}

		try {
			const loaded = await this.store.loadThread(conversationId);
			if (!loaded || this.deletedDuringBuild.has(conversationId)) {
				this.removeThread(conversationId);
				return;
			}
			const latestMeta = this.store.getThreadMetadata(conversationId);
			if (!latestMeta) {
				this.removeThread(conversationId);
				return;
			}
			const doc = this.buildDocFromMessages(latestMeta, loaded.messages);
			this.setDoc(doc);
			this.enforceGlobalMemoryCap();
		} catch {
			// Ignore transient ENOENT or disk read errors when a thread is deleted concurrently.
		}
	}

	/** Unsubscribes from store change events and frees in-memory index data. */
	public dispose(): void {
		this.subscription.dispose();
		this.invalidate();
	}

	/** Runs single-flight lazy cold build in batch-8 yielding chunks. */
	private async ensureBuilt(): Promise<void> {
		if (this.built) {
			return;
		}
		if (!this.pendingBuild) {
			this.pendingBuild = this.performColdBuild().finally(() => {
				this.pendingBuild = undefined;
			});
		}
		await this.pendingBuild;
	}

	/** Reads all persisted thread transcripts in yielded batches with concurrent-delete protection. */
	private async performColdBuild(): Promise<void> {
		await this.store.initialize();
		this.deletedDuringBuild.clear();
		const allMeta = this.store.listThreadMetadata({ includeArchived: true });

		for (let i = 0; i < allMeta.length; i += COLD_BUILD_BATCH_SIZE) {
			const batch = allMeta.slice(i, i + COLD_BUILD_BATCH_SIZE);
			await Promise.all(
				batch.map(async (meta) => {
					if (this.deletedDuringBuild.has(meta.id)) {
						return;
					}
					try {
						const loaded = await this.store.loadThread(meta.id);
						if (!loaded || this.deletedDuringBuild.has(meta.id)) {
							return;
						}
						const latestMeta = this.store.getThreadMetadata(meta.id);
						if (!latestMeta) {
							return;
						}
						const doc = this.buildDocFromMessages(latestMeta, loaded.messages);
						this.setDoc(doc);
					} catch {
						// Ignore transient ENOENT if a thread was deleted concurrently.
					}
				})
			);
			this.enforceGlobalMemoryCap();
			if (i + COLD_BUILD_BATCH_SIZE < allMeta.length) {
				await yieldEventLoop();
			}
		}

		for (const deletedId of this.deletedDuringBuild) {
			this.removeThread(deletedId);
		}
		this.deletedDuringBuild.clear();
		this.built = true;
	}

	/** Reacts to `ConversationStore.onDidChange` events incrementally. */
	private handleStoreChange(event: ConversationChangeEvent): void {
		switch (event.kind) {
			case 'reloaded':
				this.invalidate();
				break;
			case 'deleted':
				if (event.conversationId) {
					this.removeThread(event.conversationId);
				}
				break;
			case 'renamed':
			case 'metadataUpdated':
				if (event.conversationId) {
					void this.upsertThread(event.conversationId, true);
				}
				break;
			case 'created':
			case 'messagesUpdated':
				if (event.conversationId) {
					void this.upsertThread(event.conversationId, false);
				}
				break;
			case 'activeChanged':
			default:
				break;
		}
	}

	/** Constructs an {@link IndexedConversationDoc} from thread metadata and loaded messages. */
	private buildDocFromMessages(
		meta: ConversationThreadMetadataV2,
		messages: readonly ChatMessage[]
	): IndexedConversationDoc {
		const indexedMessages: IndexedMessageEntry[] = [];
		let remainingChars = this.maxThreadChars;

		// Index newest-to-oldest or oldest-to-newest? Index oldest-to-newest up to budget,
		// prioritizing substantive user/assistant messages while excluding system dividers.
		for (const msg of messages) {
			if (!isSubstantiveMessage(msg)) {
				continue;
			}
			const role: 'user' | 'assistant' = msg.role === 'assistant' ? 'assistant' : 'user';
			const allowed = Math.min(MAX_MESSAGE_INDEX_CHARS, remainingChars);
			const lowerText = allowed > 0 ? normalizeForIndex(msg.text, allowed) : '';
			remainingChars = Math.max(0, remainingChars - lowerText.length);
			indexedMessages.push({
				messageId: msg.id,
				role,
				timestamp: msg.timestamp,
				lowerText,
				harnessId: msg.harnessId,
				modelId: msg.modelId,
			});
		}

		const referencedFiles = collectReferencedFiles(messages);
		return this.buildDoc(meta, indexedMessages, referencedFiles, false);
	}

	/** Builds a complete {@link IndexedConversationDoc} combining metadata, pre-indexed messages, and tokens. */
	private buildDoc(
		meta: ConversationThreadMetadataV2,
		messages: IndexedMessageEntry[],
		referencedFiles: string[],
		bodiesEvicted: boolean
	): IndexedConversationDoc {
		const distinctHarnessSet = new Set<string>(meta.distinctHarnessIds ?? []);
		if (meta.harnessId) {
			distinctHarnessSet.add(meta.harnessId);
		}
		const distinctModelSet = new Set<string>(meta.distinctModelIds ?? []);
		if (meta.lastModelId) {
			distinctModelSet.add(meta.lastModelId);
		}
		for (const msg of messages) {
			if (msg.harnessId) {
				distinctHarnessSet.add(msg.harnessId);
			}
			if (msg.modelId) {
				distinctModelSet.add(msg.modelId);
			}
		}

		const distinctHarnessIds = [...distinctHarnessSet];
		const distinctModelIds = [...distinctModelSet];
		const harnessDisplayName = meta.harnessId
			? (this.resolveHarnessDisplayName?.(meta.harnessId) ?? meta.harnessId)
			: undefined;

		const metaTokenParts: string[] = [];
		for (const hId of distinctHarnessIds) {
			metaTokenParts.push(hId);
			const display = this.resolveHarnessDisplayName?.(hId);
			if (display && display !== hId) {
				metaTokenParts.push(display);
			}
		}
		for (const mId of distinctModelIds) {
			metaTokenParts.push(mId);
		}

		let bodyChars = 0;
		for (const entry of messages) {
			bodyChars += entry.lowerText.length;
		}
		// Conservative 2 bytes/char estimate so UTF-16 worst-case stays strictly under cap.
		const estimatedBodyBytes = bodyChars * 2;

		return {
			conversationId: meta.id,
			title: meta.title,
			lowerTitle: meta.title.toLowerCase(),
			titleSource: meta.titleSource,
			createdAt: meta.createdAt,
			updatedAt: meta.updatedAt,
			pinned: meta.pinned,
			archived: meta.archived,
			harnessId: meta.harnessId,
			harnessDisplayName,
			modelId: meta.lastModelId,
			distinctHarnessIds,
			distinctModelIds,
			lowerMetaTokens: metaTokenParts.join(' ').toLowerCase(),
			referencedFiles,
			lowerReferencedFiles: referencedFiles.join('\n').toLowerCase(),
			messageCount: meta.messageCount,
			lastMessagePreview: meta.lastMessagePreview,
			messages,
			estimatedBodyBytes,
			bodiesEvicted,
		};
	}

	/** Replaces a document in the map while keeping `totalEstimatedBytes` exact. */
	private setDoc(doc: IndexedConversationDoc): void {
		const prev = this.docs.get(doc.conversationId);
		if (prev) {
			this.totalEstimatedBytes = Math.max(
				0,
				this.totalEstimatedBytes - prev.estimatedBodyBytes
			);
		}
		this.docs.set(doc.conversationId, doc);
		this.totalEstimatedBytes += doc.estimatedBodyBytes;
	}

	/** Evicts oldest `updatedAt` message bodies (keeping titles/metadata) when RAM exceeds the cap. */
	private enforceGlobalMemoryCap(): void {
		if (this.totalEstimatedBytes <= this.maxTotalBytes) {
			return;
		}
		const candidates = [...this.docs.values()]
			.filter((doc) => doc.estimatedBodyBytes > 0)
			.sort((a, b) => a.updatedAt - b.updatedAt);

		for (const doc of candidates) {
			if (this.totalEstimatedBytes <= this.maxTotalBytes) {
				break;
			}
			this.totalEstimatedBytes = Math.max(
				0,
				this.totalEstimatedBytes - doc.estimatedBodyBytes
			);
			doc.messages = [];
			doc.estimatedBodyBytes = 0;
			doc.bodiesEvicted = true;
		}
	}
}
