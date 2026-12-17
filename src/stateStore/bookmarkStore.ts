import { LOG_SCOPES } from '../constants';
import { logger } from '../utils/logger/logger';
import { SelectedLineChunk } from './lineStore';

export interface BookmarkItem extends SelectedLineChunk {
	createdAt: number;
}

export class BookmarkStore {
	/** Holds bookmarked line chunks captured during the current session in insertion order. */
	private readonly storedBookmarks: BookmarkItem[] = [];

	/**
	 * Converts selected line chunks into cloned {@link BookmarkItem} entries stamped with
	 * `Date.now()`, appends them to the store, logs the update via {@link logger}, and
	 * returns the updated total bookmark count.
	 *
	 * @example
	 * const count = bookmarkStore.addBookmarks(extractedChunks);
	 *
	 * @see {@link SelectedLineChunk}
	 */
	public addBookmarks(chunks: readonly SelectedLineChunk[]): number {
		if (chunks.length === 0) {
			return this.storedBookmarks.length;
		}

		const createdAt = Date.now();
		const newBookmarks: BookmarkItem[] = chunks.map((chunk) => ({
			...chunk,
			lines: [...chunk.lines],
			createdAt,
		}));

		this.storedBookmarks.push(...newBookmarks);
		logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Stored bookmarks', {
			addedCount: newBookmarks.length,
			totalBookmarks: this.storedBookmarks.length,
			bookmarks: newBookmarks,
		});
		return this.storedBookmarks.length;
	}

	/** Removes a stored bookmark by its unique ID and returns whether a matching entry was removed. */
	public removeBookmark(bookmarkId: string): boolean {
		const index = this.storedBookmarks.findIndex((bookmark) => bookmark.id === bookmarkId);
		if (index === -1) {
			return false;
		}
		this.storedBookmarks.splice(index, 1);
		return true;
	}

	/** Finds a stored bookmark by its unique ID and returns a cloned copy, or `undefined` if not found. */
	public getBookmark(bookmarkId: string): BookmarkItem | undefined {
		const found = this.storedBookmarks.find((bookmark) => bookmark.id === bookmarkId);
		if (!found) {
			return undefined;
		}
		return {
			...found,
			lines: [...found.lines],
		};
	}

	/** Returns a shallow copy of all stored bookmarks to prevent external mutation. */
	public getBookmarks(): readonly BookmarkItem[] {
		return [...this.storedBookmarks];
	}

	/** Removes all stored bookmarks from the current session. */
	public clearBookmarks(): void {
		this.storedBookmarks.length = 0;
	}
}
