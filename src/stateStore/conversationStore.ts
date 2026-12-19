import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import { HARNESS_CONFIG, LOG_SCOPES } from '../constants';
import { logger } from '../utils/logger/logger';
import type { ChatMessage } from './messageStore';

/** Persisted multi-turn conversation thread bound to a harness and external session ID. */
export interface ConversationThread {
	id: string;
	title: string;
	createdAt: number;
	updatedAt: number;
	harnessId?: string;
	externalSessionId?: string;
	pinned?: boolean;
	archived?: boolean;
	messages: ChatMessage[];
}

/** Lightweight metadata record stored in `workspaceState` while messages live on disk. */
interface ConversationThreadMetadata {
	id: string;
	title: string;
	createdAt: number;
	updatedAt: number;
	harnessId?: string;
	externalSessionId?: string;
	pinned?: boolean;
	archived?: boolean;
	/** Inline fallback used only when `context.storageUri` is unavailable (e.g. untitled workspace). */
	inlineMessages?: ChatMessage[];
}

/** Options for creating a new conversation thread. */
export interface CreateConversationOptions {
	title?: string;
	harnessId?: string;
	externalSessionId?: string;
}

/** Patchable thread metadata fields updated when a session connects or renames. */
export interface UpdateConversationMetadata {
	title?: string;
	harnessId?: string;
	externalSessionId?: string;
	pinned?: boolean;
	archived?: boolean;
}

const DEFAULT_THREAD_TITLE = 'New chat';
const MAX_DERIVED_TITLE_LENGTH = 60;

/** Derives a concise thread title from the first user prompt when still using the default title. */
function deriveTitleFromMessage(text: string): string {
	const singleLine = text.replace(/\s+/g, ' ').trim();
	if (!singleLine) {
		return DEFAULT_THREAD_TITLE;
	}
	return singleLine.length > MAX_DERIVED_TITLE_LENGTH
		? `${singleLine.slice(0, MAX_DERIVED_TITLE_LENGTH - 1).trimEnd()}…`
		: singleLine;
}

/**
 * Persists multiple Zolari conversation threads across VS Code reloads.
 * Stores lightweight thread metadata in `ExtensionContext.workspaceState` and
 * offloads full message arrays to `ExtensionContext.storageUri/conversations/<id>.json`
 * whenever workspace storage is available, falling back to inline `workspaceState`
 * persistence when no workspace folder is open.
 */
export class ConversationStore {
	private readonly context: vscode.ExtensionContext;
	private readonly threads = new Map<string, ConversationThread>();
	private activeThreadId: string | undefined;
	private initialized = false;

	/** Creates a workspace-scoped conversation store bound to the extension context. */
	public constructor(context: vscode.ExtensionContext) {
		this.context = context;
	}

	/** Loads persisted conversation threads and active thread selection from storage. */
	public async initialize(): Promise<void> {
		if (this.initialized) {
			return;
		}
		this.initialized = true;

		const savedIndex =
			this.context.workspaceState.get<ConversationThreadMetadata[]>(
				HARNESS_CONFIG.CONVERSATIONS_STATE_KEY
			) ?? [];

		for (const meta of savedIndex) {
			const messages = await this.loadThreadMessages(meta);
			this.threads.set(meta.id, {
				id: meta.id,
				title: meta.title || DEFAULT_THREAD_TITLE,
				createdAt: meta.createdAt,
				updatedAt: meta.updatedAt,
				harnessId: meta.harnessId,
				externalSessionId: meta.externalSessionId,
				pinned: meta.pinned,
				archived: meta.archived,
				messages,
			});
		}

		const savedActiveId = this.context.workspaceState.get<string>(
			HARNESS_CONFIG.ACTIVE_CONVERSATION_STATE_KEY
		);
		if (savedActiveId && this.threads.has(savedActiveId)) {
			this.activeThreadId = savedActiveId;
		}

		logger.info(LOG_SCOPES.CONVERSATION_STORE, 'Initialized ConversationStore', () => ({
			threadCount: this.threads.size,
			activeThreadId: this.activeThreadId,
		}));
	}

	/** Creates a new conversation thread, makes it active, and persists it. */
	public async createThread(
		options?: CreateConversationOptions
	): Promise<ConversationThread> {
		const now = Date.now();
		const thread: ConversationThread = {
			id: crypto.randomUUID(),
			title: options?.title?.trim() || DEFAULT_THREAD_TITLE,
			createdAt: now,
			updatedAt: now,
			harnessId: options?.harnessId,
			externalSessionId: options?.externalSessionId,
			messages: [],
		};

		this.threads.set(thread.id, thread);
		this.activeThreadId = thread.id;
		await this.persistThread(thread);
		await this.persistIndex();
		return this.cloneThread(thread);
	}

	/** Returns the active conversation thread, or `undefined` if none is selected. */
	public getActiveThread(): ConversationThread | undefined {
		if (!this.activeThreadId) {
			return undefined;
		}
		const thread = this.threads.get(this.activeThreadId);
		return thread ? this.cloneThread(thread) : undefined;
	}

	/** Returns the active thread or creates a fresh one if no thread is active yet. */
	public async getOrCreateActiveThread(
		defaultHarnessId?: string
	): Promise<ConversationThread> {
		const existing = this.getActiveThread();
		if (existing) {
			return existing;
		}
		return this.createThread({ harnessId: defaultHarnessId });
	}

	/** Looks up a conversation thread by ID, returning a cloned snapshot if found. */
	public getThread(threadId: string): ConversationThread | undefined {
		const thread = this.threads.get(threadId);
		return thread ? this.cloneThread(thread) : undefined;
	}

	/** Switches the active conversation thread ID and persists the selection. */
	public async setActiveThread(
		threadId: string
	): Promise<ConversationThread | undefined> {
		const thread = this.threads.get(threadId);
		if (!thread) {
			return undefined;
		}
		this.activeThreadId = threadId;
		await this.context.workspaceState.update(
			HARNESS_CONFIG.ACTIVE_CONVERSATION_STATE_KEY,
			threadId
		);
		return this.cloneThread(thread);
	}

	/** Lists threads ordered by pinned status first, then most recently updated. */
	public listThreads(options?: {
		includeArchived?: boolean;
	}): readonly ConversationThread[] {
		const includeArchived = options?.includeArchived ?? false;
		return [...this.threads.values()]
			.filter((thread) => includeArchived || !thread.archived)
			.sort((a, b) => {
				if (Boolean(a.pinned) !== Boolean(b.pinned)) {
					return a.pinned ? -1 : 1;
				}
				return b.updatedAt - a.updatedAt;
			})
			.map((thread) => this.cloneThread(thread));
	}

	/** Updates harness binding, external session ID, title, or pin/archive flags on a thread. */
	public async updateThreadMetadata(
		threadId: string,
		patch: UpdateConversationMetadata
	): Promise<ConversationThread | undefined> {
		const thread = this.threads.get(threadId);
		if (!thread) {
			return undefined;
		}
		if (patch.title !== undefined) {
			thread.title = patch.title.trim() || DEFAULT_THREAD_TITLE;
		}
		if (patch.harnessId !== undefined) {
			thread.harnessId = patch.harnessId;
		}
		if (patch.externalSessionId !== undefined) {
			thread.externalSessionId = patch.externalSessionId;
		}
		if (patch.pinned !== undefined) {
			thread.pinned = patch.pinned;
		}
		if (patch.archived !== undefined) {
			thread.archived = patch.archived;
		}
		thread.updatedAt = Date.now();
		await this.persistIndex();
		return this.cloneThread(thread);
	}

	/** Replaces all messages on a thread and flushes the updated transcript to storage. */
	public async saveMessages(
		threadId: string,
		messages: readonly ChatMessage[]
	): Promise<void> {
		const thread = this.threads.get(threadId);
		if (!thread) {
			return;
		}
		thread.messages = messages.map((msg) => ({ ...msg }));
		if (thread.title === DEFAULT_THREAD_TITLE) {
			const firstUser = thread.messages.find(
				(msg) => (msg.role ?? 'user') === 'user' && msg.text.trim().length > 0
			);
			if (firstUser) {
				thread.title = deriveTitleFromMessage(firstUser.text);
			}
		}
		thread.updatedAt = Date.now();
		await this.persistThread(thread);
		await this.persistIndex();
	}

	/** Inserts or updates a single message in a thread and persists the transcript. */
	public async upsertMessage(threadId: string, message: ChatMessage): Promise<void> {
		const thread = this.threads.get(threadId);
		if (!thread) {
			return;
		}
		const existingIndex = thread.messages.findIndex((item) => item.id === message.id);
		const copy = { ...message };
		if (existingIndex >= 0) {
			thread.messages[existingIndex] = copy;
		} else {
			thread.messages.push(copy);
		}
		if (
			thread.title === DEFAULT_THREAD_TITLE &&
			(copy.role ?? 'user') === 'user' &&
			copy.text.trim().length > 0
		) {
			thread.title = deriveTitleFromMessage(copy.text);
		}
		thread.updatedAt = Date.now();
		await this.persistThread(thread);
		await this.persistIndex();
	}

	/** Deletes a conversation thread from memory, disk storage, and the workspace index. */
	public async deleteThread(threadId: string): Promise<boolean> {
		if (!this.threads.delete(threadId)) {
			return false;
		}
		if (this.activeThreadId === threadId) {
			this.activeThreadId = undefined;
		}
		const filePath = this.getThreadFilePath(threadId);
		if (filePath) {
			try {
				await fs.unlink(filePath);
			} catch {
				// Ignore missing file on delete.
			}
		}
		await this.persistIndex();
		return true;
	}

	/** Resolves the on-disk JSON file path for a thread inside `context.storageUri`. */
	private getThreadFilePath(threadId: string): string | undefined {
		const storagePath = this.context.storageUri?.fsPath;
		if (!storagePath) {
			return undefined;
		}
		return path.join(storagePath, 'conversations', `${threadId}.json`);
	}

	/** Loads a thread's message transcript from disk or falls back to inline metadata. */
	private async loadThreadMessages(
		meta: ConversationThreadMetadata
	): Promise<ChatMessage[]> {
		const filePath = this.getThreadFilePath(meta.id);
		if (filePath) {
			try {
				const raw = await fs.readFile(filePath, 'utf8');
				const parsed = JSON.parse(raw) as unknown;
				if (Array.isArray(parsed)) {
					return parsed as ChatMessage[];
				}
			} catch {
				// Fall back to inline messages if file has not been written yet.
			}
		}
		return Array.isArray(meta.inlineMessages) ? [...meta.inlineMessages] : [];
	}

	/** Writes a thread's message transcript to `storageUri/conversations/<id>.json` when available. */
	private async persistThread(thread: ConversationThread): Promise<void> {
		const filePath = this.getThreadFilePath(thread.id);
		if (!filePath) {
			return;
		}
		try {
			await fs.mkdir(path.dirname(filePath), { recursive: true });
			await fs.writeFile(filePath, JSON.stringify(thread.messages), 'utf8');
		} catch (error) {
			logger.warn(LOG_SCOPES.CONVERSATION_STORE, 'Failed to write thread transcript file', () => ({
				threadId: thread.id,
				error: error instanceof Error ? error.message : String(error),
			}));
		}
	}

	/** Persists the thread index and active thread ID into `ExtensionContext.workspaceState`. */
	private async persistIndex(): Promise<void> {
		const hasDiskStorage = Boolean(this.context.storageUri?.fsPath);
		const index: ConversationThreadMetadata[] = [...this.threads.values()].map(
			(thread) => ({
				id: thread.id,
				title: thread.title,
				createdAt: thread.createdAt,
				updatedAt: thread.updatedAt,
				harnessId: thread.harnessId,
				externalSessionId: thread.externalSessionId,
				pinned: thread.pinned,
				archived: thread.archived,
				...(hasDiskStorage ? {} : { inlineMessages: thread.messages }),
			})
		);

		await this.context.workspaceState.update(
			HARNESS_CONFIG.CONVERSATIONS_STATE_KEY,
			index
		);
		await this.context.workspaceState.update(
			HARNESS_CONFIG.ACTIVE_CONVERSATION_STATE_KEY,
			this.activeThreadId
		);
	}

	/** Returns a shallow clone of a thread and its messages array to prevent accidental mutation. */
	private cloneThread(thread: ConversationThread): ConversationThread {
		return {
			...thread,
			messages: thread.messages.map((msg) => ({ ...msg })),
		};
	}
}
