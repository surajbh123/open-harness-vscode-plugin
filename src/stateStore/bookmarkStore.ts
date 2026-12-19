import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import { BOOKMARK_STORAGE, DEFAULT_BOOKMARK_CATEGORY, LOG_SCOPES } from '../constants';
import { logger } from '../utils/logger/logger';
import type {
	BookmarkCategory,
	BookmarkItem,
	BookmarkStoreSnapshot,
	TrashedBookmarkItem,
} from './bookmarkTypes';
import type { SelectedLineChunk } from './lineStore';

export type {
	BookmarkCategory,
	BookmarkItem,
	BookmarkStoreSnapshot,
	TrashedBookmarkItem,
};

/** Resolved filesystem and workspace-relative paths for a stored bookmark. */
interface ResolvedBookmarkPaths {
	absolutePath: string;
	relativePath: string;
}

/**
 * Resolves both the absolute filesystem path and workspace-relative POSIX path for a
 * bookmarked file, prefixing the workspace folder name in multi-root workspaces and
 * falling back to a normalized path when outside a workspace.
 */
function resolveBookmarkPaths(rawPath: string): ResolvedBookmarkPaths {
	const trimmed = rawPath.trim();
	if (!trimmed) {
		return { absolutePath: '', relativePath: '' };
	}

	const folders = vscode.workspace.workspaceFolders;
	const primaryRoot = folders?.[0]?.uri.fsPath;
	const absolutePath = path.isAbsolute(trimmed)
		? path.resolve(trimmed)
		: primaryRoot
			? path.resolve(primaryRoot, trimmed)
			: trimmed;

	if (!folders || folders.length === 0) {
		return {
			absolutePath,
			relativePath: absolutePath.replace(/\\/g, '/'),
		};
	}

	const uri = vscode.Uri.file(absolutePath);
	const includeWorkspaceFolder = folders.length > 1;
	const relativePath = vscode.workspace
		.asRelativePath(uri, includeWorkspaceFolder)
		.replace(/\\/g, '/');

	return {
		absolutePath,
		relativePath,
	};
}

/** Serialized on-disk payload for persisted bookmark store snapshots. */
interface PersistedBookmarkStoreState {
	version: number;
	bookmarks: BookmarkItem[];
	trashedBookmarks: TrashedBookmarkItem[];
	categories: BookmarkCategory[];
	activeCategoryId: string;
}

/** Type guard verifying an unknown JSON value is a non-null plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validates and hydrates a persisted category record, returning `undefined` if malformed. */
function hydrateCategory(raw: unknown): BookmarkCategory | undefined {
	if (!isRecord(raw)) {
		return undefined;
	}
	if (typeof raw.id !== 'string' || !raw.id.trim() || typeof raw.name !== 'string' || !raw.name.trim()) {
		return undefined;
	}
	return {
		id: raw.id,
		name: raw.name.trim(),
		createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
		...(raw.isDefault === true ? { isDefault: true } : {}),
	};
}

/** Validates and hydrates a persisted bookmark entry, backfilling missing path fields when needed. */
function hydrateBookmarkItem(
	raw: unknown,
	fallbackCategoryId: string,
	validCategoryIds: ReadonlySet<string>
): BookmarkItem | undefined {
	if (!isRecord(raw)) {
		return undefined;
	}
	if (
		typeof raw.id !== 'string' ||
		!raw.id ||
		typeof raw.fileName !== 'string' ||
		typeof raw.startLine !== 'number' ||
		typeof raw.endLine !== 'number' ||
		!Array.isArray(raw.lines)
	) {
		return undefined;
	}

	const rawAbsolute = typeof raw.absolutePath === 'string' && raw.absolutePath.trim() ? raw.absolutePath : '';
	const rawRelative = typeof raw.relativePath === 'string' && raw.relativePath.trim() ? raw.relativePath : '';
	const resolved = resolveBookmarkPaths(rawAbsolute || raw.fileName);
	const categoryId =
		typeof raw.categoryId === 'string' && validCategoryIds.has(raw.categoryId)
			? raw.categoryId
			: fallbackCategoryId;
	const tags = Array.isArray(raw.tags)
		? raw.tags
			.filter((tag): tag is string => typeof tag === 'string')
			.map(normalizeTag)
			.filter((tag): tag is string => Boolean(tag))
		: [];
	const lines = raw.lines.filter((line): line is string => typeof line === 'string');

	return {
		id: raw.id,
		fileName: raw.fileName,
		absolutePath: rawAbsolute || resolved.absolutePath,
		relativePath: rawRelative || resolved.relativePath,
		startLine: raw.startLine,
		endLine: raw.endLine,
		lines,
		...(typeof raw.languageId === 'string' && raw.languageId ? { languageId: raw.languageId } : {}),
		categoryId,
		tags,
		note: typeof raw.note === 'string' ? raw.note : '',
		createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
	};
}

/** Validates and hydrates a persisted soft-deleted bookmark entry. */
function hydrateTrashedBookmarkItem(
	raw: unknown,
	fallbackCategoryId: string,
	validCategoryIds: ReadonlySet<string>
): TrashedBookmarkItem | undefined {
	const base = hydrateBookmarkItem(raw, fallbackCategoryId, validCategoryIds);
	if (!base || !isRecord(raw)) {
		return undefined;
	}
	return {
		...base,
		deletedAt: typeof raw.deletedAt === 'number' && Number.isFinite(raw.deletedAt) ? raw.deletedAt : Date.now(),
	};
}

/** Normalizes a user-entered tag by trimming whitespace and ensuring a single leading `#`. */
function normalizeTag(rawTag: string): string {
	const cleaned = rawTag.trim().replace(/^#+/, '').trim();
	return cleaned ? `#${cleaned}` : '';
}

/** Returns a deep-cloned copy of a bookmark so external callers cannot mutate store internals. */
function cloneBookmark(bookmark: BookmarkItem): BookmarkItem {
	return {
		...bookmark,
		lines: [...bookmark.lines],
		tags: [...bookmark.tags],
	};
}

/** Returns a deep-cloned copy of a trashed bookmark entry. */
function cloneTrashedBookmark(bookmark: TrashedBookmarkItem): TrashedBookmarkItem {
	return {
		...cloneBookmark(bookmark),
		deletedAt: bookmark.deletedAt,
	};
}

/**
 * Workspace-persisted store managing Zolari bookmarks, custom categories, active category
 * routing, tags, editable notes, and soft-deleted Trash entries with recovery support.
 * Persists snapshots to `ExtensionContext.storageUri/bookmarks.json` whenever workspace
 * storage is available, falling back to `ExtensionContext.workspaceState` when no
 * workspace folder is open (or staying in-memory when constructed without a context).
 */
export class BookmarkStore {
	/** Optional extension context enabling disk and workspaceState persistence across IDE reloads. */
	private readonly context?: vscode.ExtensionContext;

	/** Ordered list of bookmark categories, always starting with the built-in default category. */
	private readonly categories: BookmarkCategory[];

	/** ID of the category that automatically receives newly bookmarked editor selections. */
	private activeCategoryId: string;

	/** Holds active bookmarked line chunks in insertion order. */
	private readonly storedBookmarks: BookmarkItem[] = [];

	/** Holds soft-deleted bookmarks that the user can inspect and restore later. */
	private readonly trashedBookmarks: TrashedBookmarkItem[] = [];

	/** Tracks whether persisted state has already been loaded for this session. */
	private initialized = false;

	/** Serializes asynchronous disk writes so rapid mutations never race or corrupt storage. */
	private persistQueue: Promise<void> = Promise.resolve();

	/** Initializes the store with the built-in default category set as active. */
	public constructor(context?: vscode.ExtensionContext) {
		this.context = context;
		const defaultCategory: BookmarkCategory = {
			id: DEFAULT_BOOKMARK_CATEGORY.ID,
			name: DEFAULT_BOOKMARK_CATEGORY.NAME,
			createdAt: Date.now(),
			isDefault: true,
		};
		this.categories = [defaultCategory];
		this.activeCategoryId = defaultCategory.id;
	}

	/**
	 * Loads persisted categories, active category selection, bookmarks, and Trash entries
	 * from `ExtensionContext.storageUri/bookmarks.json` (falling back to `workspaceState`).
	 * Safe to call multiple times; preserves any items added before initialization completed.
	 */
	public async initialize(): Promise<void> {
		if (this.initialized) {
			return;
		}
		this.initialized = true;

		if (!this.context) {
			return;
		}

		const persisted = await this.loadPersistedState();
		if (!persisted) {
			logger.debug(LOG_SCOPES.BOOKMARK_STORE, 'No persisted bookmarks found; starting fresh');
			return;
		}

		const defaultCategory = this.categories[0];
		const seenCategoryIds = new Set<string>([defaultCategory.id]);
		const hydratedCategories: BookmarkCategory[] = [defaultCategory];

		if (Array.isArray(persisted.categories)) {
			for (const rawCategory of persisted.categories) {
				const category = hydrateCategory(rawCategory);
				if (!category) {
					continue;
				}
				if (category.id === defaultCategory.id) {
					defaultCategory.createdAt = category.createdAt;
					continue;
				}
				if (!seenCategoryIds.has(category.id)) {
					seenCategoryIds.add(category.id);
					hydratedCategories.push(category);
				}
			}
		}

		// Preserve any custom categories created in-memory before initialize() resolved.
		for (const inMemoryCategory of this.categories.slice(1)) {
			if (!seenCategoryIds.has(inMemoryCategory.id)) {
				seenCategoryIds.add(inMemoryCategory.id);
				hydratedCategories.push(inMemoryCategory);
			}
		}

		this.categories.length = 0;
		this.categories.push(...hydratedCategories);

		const validCategoryIds = new Set(this.categories.map((category) => category.id));
		if (
			typeof persisted.activeCategoryId === 'string' &&
			validCategoryIds.has(persisted.activeCategoryId)
		) {
			this.activeCategoryId = persisted.activeCategoryId;
		}

		const existingBookmarkIds = new Set(this.storedBookmarks.map((bookmark) => bookmark.id));
		const hydratedBookmarks: BookmarkItem[] = [];
		if (Array.isArray(persisted.bookmarks)) {
			for (const rawBookmark of persisted.bookmarks) {
				const hydrated = hydrateBookmarkItem(rawBookmark, defaultCategory.id, validCategoryIds);
				if (hydrated && !existingBookmarkIds.has(hydrated.id)) {
					existingBookmarkIds.add(hydrated.id);
					hydratedBookmarks.push(hydrated);
				}
			}
		}
		if (hydratedBookmarks.length > 0) {
			this.storedBookmarks.unshift(...hydratedBookmarks);
		}

		const existingTrashedIds = new Set(this.trashedBookmarks.map((bookmark) => bookmark.id));
		const hydratedTrashed: TrashedBookmarkItem[] = [];
		if (Array.isArray(persisted.trashedBookmarks)) {
			for (const rawTrashed of persisted.trashedBookmarks) {
				const hydrated = hydrateTrashedBookmarkItem(
					rawTrashed,
					defaultCategory.id,
					validCategoryIds
				);
				if (hydrated && !existingTrashedIds.has(hydrated.id)) {
					existingTrashedIds.add(hydrated.id);
					hydratedTrashed.push(hydrated);
				}
			}
		}
		if (hydratedTrashed.length > 0) {
			this.trashedBookmarks.push(...hydratedTrashed);
		}

		logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Initialized BookmarkStore from disk', () => ({
			categoryCount: this.categories.length,
			bookmarkCount: this.storedBookmarks.length,
			trashedCount: this.trashedBookmarks.length,
			activeCategoryId: this.activeCategoryId,
		}));
	}

	/** Waits for any queued persistence writes to finish (used during extension deactivation). */
	public async flush(): Promise<void> {
		await this.persistQueue;
	}

	/** Returns cloned copies of all categories in insertion order. */
	public getCategories(): readonly BookmarkCategory[] {
		return this.categories.map((category) => ({ ...category }));
	}

	/** Returns the ID of the active category where new bookmarks are saved by default. */
	public getActiveCategoryId(): string {
		return this.activeCategoryId;
	}

	/** Updates the active destination category if the given ID exists and returns whether it succeeded. */
	public setActiveCategory(categoryId: string): boolean {
		const exists = this.categories.some((category) => category.id === categoryId);
		if (!exists) {
			return false;
		}
		this.activeCategoryId = categoryId;
		this.schedulePersist();
		logger.debug(LOG_SCOPES.BOOKMARK_STORE, 'Updated active bookmark category', () => ({ categoryId }));
		return true;
	}

	/**
	 * Creates a new custom category (or returns the existing category if a case-insensitive
	 * name match already exists), optionally sets it active, and returns a cloned copy.
	 */
	public createCategory(name: string, setActive = true): BookmarkCategory | undefined {
		const trimmed = name.trim();
		if (!trimmed) {
			return undefined;
		}

		const existing = this.categories.find(
			(category) => category.name.toLowerCase() === trimmed.toLowerCase()
		);
		if (existing) {
			if (setActive && this.activeCategoryId !== existing.id) {
				this.activeCategoryId = existing.id;
				this.schedulePersist();
			}
			return { ...existing };
		}

		const created: BookmarkCategory = {
			id: crypto.randomUUID(),
			name: trimmed,
			createdAt: Date.now(),
		};
		this.categories.push(created);
		if (setActive) {
			this.activeCategoryId = created.id;
		}
		this.schedulePersist();
		logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Created bookmark category', () => ({
			category: created,
			activeCategoryId: this.activeCategoryId,
		}));
		return { ...created };
	}

	/**
	 * Deletes a non-default category, reassigns its active bookmarks to the default category,
	 * resets `activeCategoryId` if needed, and returns whether a category was removed.
	 */
	public deleteCategory(categoryId: string): boolean {
		const index = this.categories.findIndex((category) => category.id === categoryId);
		if (index === -1 || this.categories[index].isDefault) {
			return false;
		}

		const defaultCategoryId = this.getDefaultCategoryId();
		this.categories.splice(index, 1);

		for (const bookmark of this.storedBookmarks) {
			if (bookmark.categoryId === categoryId) {
				bookmark.categoryId = defaultCategoryId;
			}
		}

		if (this.activeCategoryId === categoryId) {
			this.activeCategoryId = defaultCategoryId;
		}

		this.schedulePersist();
		logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Deleted bookmark category', () => ({
			categoryId,
			fallbackCategoryId: defaultCategoryId,
		}));
		return true;
	}

	/**
	 * Converts selected line chunks into cloned {@link BookmarkItem} entries stamped with
	 * resolved `absolutePath` / `relativePath` values and `Date.now()`, routed to `categoryId`
	 * (or {@link activeCategoryId}), appends them to the store, logs the update via
	 * {@link logger}, and returns the updated bookmark count.
	 *
	 * @example
	 * const count = bookmarkStore.addBookmarks(extractedChunks);
	 *
	 * @see {@link SelectedLineChunk}
	 */
	public addBookmarks(chunks: readonly SelectedLineChunk[], categoryId?: string): number {
		if (chunks.length === 0) {
			return this.storedBookmarks.length;
		}

		const targetCategoryId =
			categoryId && this.categories.some((category) => category.id === categoryId)
				? categoryId
				: this.activeCategoryId;

		const createdAt = Date.now();
		const newBookmarks: BookmarkItem[] = chunks.map((chunk) => {
			const { absolutePath, relativePath } = resolveBookmarkPaths(chunk.fileName);
			return {
				...chunk,
				absolutePath,
				relativePath,
				lines: [...chunk.lines],
				categoryId: targetCategoryId,
				tags: [],
				note: chunk.note ?? '',
				createdAt,
			};
		});

		this.storedBookmarks.push(...newBookmarks);
		this.schedulePersist();
		logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Stored bookmarks', () => ({
			addedCount: newBookmarks.length,
			categoryId: targetCategoryId,
			totalBookmarks: this.storedBookmarks.length,
			bookmarks: newBookmarks,
		}));
		return this.storedBookmarks.length;
	}

	/** Moves a single bookmark into Trash (soft-delete) and returns whether a matching entry was moved. */
	public removeBookmark(bookmarkId: string): boolean {
		const index = this.storedBookmarks.findIndex((bookmark) => bookmark.id === bookmarkId);
		if (index === -1) {
			return false;
		}
		const [removed] = this.storedBookmarks.splice(index, 1);
		this.trashedBookmarks.unshift({
			...removed,
			deletedAt: Date.now(),
		});
		this.schedulePersist();
		logger.debug(LOG_SCOPES.BOOKMARK_STORE, 'Moved bookmark to trash', () => ({ bookmarkId }));
		return true;
	}

	/**
	 * Soft-deletes bookmarks by moving either all active bookmarks or only those belonging
	 * to `categoryId` into Trash, returning how many bookmarks were moved.
	 */
	public clearBookmarks(categoryId?: string): number {
		const deletedAt = Date.now();
		let movedCount = 0;

		for (let i = this.storedBookmarks.length - 1; i >= 0; i--) {
			const bookmark = this.storedBookmarks[i];
			if (!categoryId || bookmark.categoryId === categoryId) {
				this.storedBookmarks.splice(i, 1);
				this.trashedBookmarks.unshift({
					...bookmark,
					deletedAt,
				});
				movedCount += 1;
			}
		}

		if (movedCount > 0) {
			this.schedulePersist();
			logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Moved bookmarks to trash', () => ({
				categoryId: categoryId ?? 'all',
				movedCount,
				trashedTotal: this.trashedBookmarks.length,
			}));
		}
		return movedCount;
	}

	/**
	 * Restores a single soft-deleted bookmark from Trash back to active bookmarks, falling
	 * back to the default category if its original category was deleted.
	 */
	public restoreBookmark(bookmarkId: string): boolean {
		const index = this.trashedBookmarks.findIndex((bookmark) => bookmark.id === bookmarkId);
		if (index === -1) {
			return false;
		}
		const [trashed] = this.trashedBookmarks.splice(index, 1);
		const categoryExists = this.categories.some((category) => category.id === trashed.categoryId);
		const { deletedAt: _deletedAt, ...restored } = trashed;
		this.storedBookmarks.push({
			...restored,
			categoryId: categoryExists ? restored.categoryId : this.getDefaultCategoryId(),
		});
		this.schedulePersist();
		logger.debug(LOG_SCOPES.BOOKMARK_STORE, 'Restored bookmark from trash', () => ({ bookmarkId }));
		return true;
	}

	/** Restores all soft-deleted bookmarks from Trash back into active bookmarks and returns the restored count. */
	public restoreAllFromTrash(): number {
		const count = this.trashedBookmarks.length;
		if (count === 0) {
			return 0;
		}

		const defaultCategoryId = this.getDefaultCategoryId();
		while (this.trashedBookmarks.length > 0) {
			const trashed = this.trashedBookmarks.pop();
			if (!trashed) {
				break;
			}
			const categoryExists = this.categories.some((category) => category.id === trashed.categoryId);
			const { deletedAt: _deletedAt, ...restored } = trashed;
			this.storedBookmarks.push({
				...restored,
				categoryId: categoryExists ? restored.categoryId : defaultCategoryId,
			});
		}

		this.schedulePersist();
		logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Restored all bookmarks from trash', () => ({
			restoredCount: count,
		}));
		return count;
	}

	/** Updates the editable note attached to an active bookmark and returns whether it existed. */
	public updateBookmarkNote(bookmarkId: string, note: string): boolean {
		const target = this.storedBookmarks.find((bookmark) => bookmark.id === bookmarkId);
		if (!target) {
			return false;
		}
		target.note = note;
		this.schedulePersist();
		return true;
	}

	/** Normalizes and adds a `#tag` to an active bookmark if not already present. */
	public addBookmarkTag(bookmarkId: string, rawTag: string): boolean {
		const target = this.storedBookmarks.find((bookmark) => bookmark.id === bookmarkId);
		const normalized = normalizeTag(rawTag);
		if (!target || !normalized) {
			return false;
		}
		const exists = target.tags.some((tag) => tag.toLowerCase() === normalized.toLowerCase());
		if (exists) {
			return false;
		}
		target.tags.push(normalized);
		this.schedulePersist();
		return true;
	}

	/** Removes a tag from an active bookmark (case-insensitive) and returns whether it was removed. */
	public removeBookmarkTag(bookmarkId: string, rawTag: string): boolean {
		const target = this.storedBookmarks.find((bookmark) => bookmark.id === bookmarkId);
		const normalized = normalizeTag(rawTag);
		if (!target || !normalized) {
			return false;
		}
		const index = target.tags.findIndex((tag) => tag.toLowerCase() === normalized.toLowerCase());
		if (index === -1) {
			return false;
		}
		target.tags.splice(index, 1);
		this.schedulePersist();
		return true;
	}

	/** Moves an active bookmark into another existing category and returns whether the update succeeded. */
	public moveBookmarkToCategory(bookmarkId: string, categoryId: string): boolean {
		const target = this.storedBookmarks.find((bookmark) => bookmark.id === bookmarkId);
		if (!target || !this.categories.some((category) => category.id === categoryId)) {
			return false;
		}
		target.categoryId = categoryId;
		this.schedulePersist();
		return true;
	}

	/** Finds an active bookmark by its unique ID and returns a cloned copy, or `undefined` if not found. */
	public getBookmark(bookmarkId: string): BookmarkItem | undefined {
		const found = this.storedBookmarks.find((bookmark) => bookmark.id === bookmarkId);
		return found ? cloneBookmark(found) : undefined;
	}

	/** Returns cloned copies of all active bookmarks matching the provided IDs in requested order. */
	public getBookmarksByIds(bookmarkIds: readonly string[]): BookmarkItem[] {
		const byId = new Map(this.storedBookmarks.map((bookmark) => [bookmark.id, bookmark]));
		const result: BookmarkItem[] = [];
		for (const id of bookmarkIds) {
			const match = byId.get(id);
			if (match) {
				result.push(cloneBookmark(match));
			}
		}
		return result;
	}

	/** Returns cloned copies of all active bookmarks to prevent external mutation. */
	public getBookmarks(): readonly BookmarkItem[] {
		return this.storedBookmarks.map(cloneBookmark);
	}

	/** Returns cloned copies of all soft-deleted bookmarks currently in Trash. */
	public getTrashedBookmarks(): readonly TrashedBookmarkItem[] {
		return this.trashedBookmarks.map(cloneTrashedBookmark);
	}

	/** Returns an atomic cloned snapshot of bookmarks, trash, categories, and active category ID. */
	public getSnapshot(): BookmarkStoreSnapshot {
		return {
			bookmarks: this.getBookmarks(),
			trashedBookmarks: this.getTrashedBookmarks(),
			categories: this.getCategories(),
			activeCategoryId: this.activeCategoryId,
		};
	}

	/** Returns the ID of the built-in default category. */
	private getDefaultCategoryId(): string {
		const fallback = this.categories.find((category) => category.isDefault) ?? this.categories[0];
		return fallback.id;
	}

	/** Resolves the on-disk JSON file path inside `context.storageUri`, or `undefined` when unavailable. */
	private getStorageFilePath(): string | undefined {
		const storagePath = this.context?.storageUri?.fsPath;
		if (!storagePath) {
			return undefined;
		}
		return path.join(storagePath, BOOKMARK_STORAGE.FILE_NAME);
	}

	/** Reads persisted bookmark state from disk (`storageUri/bookmarks.json`), falling back to `workspaceState`. */
	private async loadPersistedState(): Promise<PersistedBookmarkStoreState | undefined> {
		const filePath = this.getStorageFilePath();
		if (filePath) {
			try {
				const raw = await fs.readFile(filePath, 'utf8');
				const parsed = JSON.parse(raw) as unknown;
				if (isRecord(parsed)) {
					return parsed as unknown as PersistedBookmarkStoreState;
				}
			} catch (error) {
				const code = (error as NodeJS.ErrnoException | undefined)?.code;
				if (code !== 'ENOENT') {
					logger.warn(LOG_SCOPES.BOOKMARK_STORE, 'Failed to read bookmarks file from disk', () => ({
						filePath,
						error: error instanceof Error ? error.message : String(error),
					}));
				}
			}
		}

		const fallback = this.context?.workspaceState.get<unknown>(BOOKMARK_STORAGE.STATE_KEY);
		if (isRecord(fallback)) {
			return fallback as unknown as PersistedBookmarkStoreState;
		}
		return undefined;
	}

	/** Queues a serialized persistence write of the latest store snapshot to disk or `workspaceState`. */
	private schedulePersist(): void {
		if (!this.context) {
			return;
		}

		this.persistQueue = this.persistQueue
			.then(() => this.persistNow())
			.catch((error: unknown) => {
				logger.warn(LOG_SCOPES.BOOKMARK_STORE, 'Failed to persist bookmarks', () => ({
					error: error instanceof Error ? error.message : String(error),
				}));
			});
	}

	/** Writes the current bookmark snapshot to `storageUri/bookmarks.json` (atomically) or `workspaceState`. */
	private async persistNow(): Promise<void> {
		if (!this.context) {
			return;
		}

		const payload: PersistedBookmarkStoreState = {
			version: BOOKMARK_STORAGE.SCHEMA_VERSION,
			bookmarks: this.storedBookmarks.map(cloneBookmark),
			trashedBookmarks: this.trashedBookmarks.map(cloneTrashedBookmark),
			categories: this.categories.map((category) => ({ ...category })),
			activeCategoryId: this.activeCategoryId,
		};

		const filePath = this.getStorageFilePath();
		if (!filePath) {
			await this.context.workspaceState.update(BOOKMARK_STORAGE.STATE_KEY, payload);
			return;
		}

		const serialized = JSON.stringify(payload, null, 2);
		await fs.mkdir(path.dirname(filePath), { recursive: true });
		const tempPath = `${filePath}.tmp`;
		try {
			await fs.writeFile(tempPath, serialized, 'utf8');
			await fs.rename(tempPath, filePath);
		} catch {
			// Fall back to direct write if atomic rename fails (e.g. transient Windows file lock).
			await fs.writeFile(filePath, serialized, 'utf8');
		}
	}
}
