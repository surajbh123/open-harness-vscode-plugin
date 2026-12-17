import type { SelectedLineChunk } from './lineStore';

/** Named bucket used to organize bookmarks and route new editor selections. */
export interface BookmarkCategory {
	id: string;
	name: string;
	createdAt: number;
	isDefault?: boolean;
}

/** Stored editor selection bookmark enriched with category, tags, note, and creation time. */
export interface BookmarkItem extends SelectedLineChunk {
	categoryId: string;
	tags: string[];
	note: string;
	createdAt: number;
}

/** Soft-deleted bookmark stored in Trash until the user chooses to restore it. */
export interface TrashedBookmarkItem extends BookmarkItem {
	deletedAt: number;
}

/** Atomic snapshot of all bookmark store state synced from extension host to webview. */
export interface BookmarkStoreSnapshot {
	bookmarks: readonly BookmarkItem[];
	trashedBookmarks: readonly TrashedBookmarkItem[];
	categories: readonly BookmarkCategory[];
	activeCategoryId: string;
}
