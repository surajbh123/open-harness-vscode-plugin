import * as crypto from 'crypto';
import { DEFAULT_BOOKMARK_CATEGORY, LOG_SCOPES } from '../constants';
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
 * Session-scoped store managing Zolari bookmarks, custom categories, active category routing,
 * tags, editable notes, and soft-deleted Trash entries with recovery support.
 */
export class BookmarkStore {
	/** Ordered list of bookmark categories, always starting with the built-in default category. */
	private readonly categories: BookmarkCategory[];

	/** ID of the category that automatically receives newly bookmarked editor selections. */
	private activeCategoryId: string;

	/** Holds active bookmarked line chunks captured during the current session in insertion order. */
	private readonly storedBookmarks: BookmarkItem[] = [];

	/** Holds soft-deleted bookmarks that the user can inspect and restore later. */
	private readonly trashedBookmarks: TrashedBookmarkItem[] = [];

	/** Initializes the store with the built-in default category set as active. */
	public constructor() {
		const defaultCategory: BookmarkCategory = {
			id: DEFAULT_BOOKMARK_CATEGORY.ID,
			name: DEFAULT_BOOKMARK_CATEGORY.NAME,
			createdAt: Date.now(),
			isDefault: true,
		};
		this.categories = [defaultCategory];
		this.activeCategoryId = defaultCategory.id;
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
		logger.debug(LOG_SCOPES.BOOKMARK_STORE, 'Updated active bookmark category', { categoryId });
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
			if (setActive) {
				this.activeCategoryId = existing.id;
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
		logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Created bookmark category', {
			category: created,
			activeCategoryId: this.activeCategoryId,
		});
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

		logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Deleted bookmark category', {
			categoryId,
			fallbackCategoryId: defaultCategoryId,
		});
		return true;
	}

	/**
	 * Converts selected line chunks into cloned {@link BookmarkItem} entries stamped with
	 * `Date.now()` and routed to `categoryId` (or {@link activeCategoryId}), appends them
	 * to the store, logs the update via {@link logger}, and returns the updated bookmark count.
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
		const newBookmarks: BookmarkItem[] = chunks.map((chunk) => ({
			...chunk,
			lines: [...chunk.lines],
			categoryId: targetCategoryId,
			tags: [],
			note: chunk.note ?? '',
			createdAt,
		}));

		this.storedBookmarks.push(...newBookmarks);
		logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Stored bookmarks', {
			addedCount: newBookmarks.length,
			categoryId: targetCategoryId,
			totalBookmarks: this.storedBookmarks.length,
			bookmarks: newBookmarks,
		});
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
		logger.debug(LOG_SCOPES.BOOKMARK_STORE, 'Moved bookmark to trash', { bookmarkId });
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
			logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Moved bookmarks to trash', {
				categoryId: categoryId ?? 'all',
				movedCount,
				trashedTotal: this.trashedBookmarks.length,
			});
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
		logger.debug(LOG_SCOPES.BOOKMARK_STORE, 'Restored bookmark from trash', { bookmarkId });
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

		logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Restored all bookmarks from trash', {
			restoredCount: count,
		});
		return count;
	}

	/** Updates the editable note attached to an active bookmark and returns whether it existed. */
	public updateBookmarkNote(bookmarkId: string, note: string): boolean {
		const target = this.storedBookmarks.find((bookmark) => bookmark.id === bookmarkId);
		if (!target) {
			return false;
		}
		target.note = note;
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
		return true;
	}

	/** Moves an active bookmark into another existing category and returns whether the update succeeded. */
	public moveBookmarkToCategory(bookmarkId: string, categoryId: string): boolean {
		const target = this.storedBookmarks.find((bookmark) => bookmark.id === bookmarkId);
		if (!target || !this.categories.some((category) => category.id === categoryId)) {
			return false;
		}
		target.categoryId = categoryId;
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
}
