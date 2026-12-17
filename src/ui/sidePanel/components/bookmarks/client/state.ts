import { BOOKMARKS_FILTER_IDS, DEFAULT_BOOKMARK_CATEGORY } from '../../../../../constants';
import type {
	BookmarkCategory,
	BookmarkItem,
	TrashedBookmarkItem,
} from '../../../../../stateStore/bookmarkTypes';
import type { BookmarksConfig, BookmarksGroupBy, BookmarksViewMode } from '../config';

/** In-memory UI and synced data state for the Bookmarks webview client. */
export interface BookmarksClientState {
	config: BookmarksConfig;
	mode: BookmarksViewMode;
	bookmarks: readonly BookmarkItem[];
	trashedBookmarks: readonly TrashedBookmarkItem[];
	categories: readonly BookmarkCategory[];
	activeCategoryId: string;
	searchQuery: string;
	categoryFilter: string;
	groupBy: BookmarksGroupBy;
	collapsedCategories: Set<string>;
	collapsedFiles: Set<string>;
	selectedBookmarkIds: Set<string>;
	previewBookmarkId: string | null;
	wordWrap: boolean;
}

/** Category bucket pairing category metadata with its matching bookmarks. */
export interface CategoryBookmarkGroup {
	category: BookmarkCategory;
	bookmarks: BookmarkItem[];
}

/** File bucket pairing a full file path with its matching bookmarks. */
export interface FileBookmarkGroup {
	fileName: string;
	bookmarks: BookmarkItem[];
}

/** Creates the initial client state for the Bookmarks webview component. */
export function createInitialBookmarksState(config: BookmarksConfig): BookmarksClientState {
	return {
		config,
		mode: 'hidden',
		bookmarks: [],
		trashedBookmarks: [],
		categories: [
			{
				id: DEFAULT_BOOKMARK_CATEGORY.ID,
				name: DEFAULT_BOOKMARK_CATEGORY.NAME,
				createdAt: 0,
				isDefault: true,
			},
		],
		activeCategoryId: DEFAULT_BOOKMARK_CATEGORY.ID,
		searchQuery: '',
		categoryFilter: BOOKMARKS_FILTER_IDS.ALL,
		groupBy: 'file',
		collapsedCategories: new Set<string>(),
		collapsedFiles: new Set<string>(),
		selectedBookmarkIds: new Set<string>(),
		previewBookmarkId: null,
		wordWrap: false,
	};
}

/** Returns whether the Full Bookmarks workspace is currently displaying the Trash recovery view. */
export function isTrashViewActive(state: BookmarksClientState): boolean {
	return state.mode === 'full' && state.categoryFilter === BOOKMARKS_FILTER_IDS.TRASH;
}

/** Reconciles client filter, multi-selection, and preview IDs after a new snapshot arrives. */
export function reconcileStateAfterSync(state: BookmarksClientState): void {
	const validCategoryIds = new Set(state.categories.map((category) => category.id));
	if (
		state.categoryFilter !== BOOKMARKS_FILTER_IDS.ALL &&
		state.categoryFilter !== BOOKMARKS_FILTER_IDS.TRASH &&
		!validCategoryIds.has(state.categoryFilter)
	) {
		state.categoryFilter = BOOKMARKS_FILTER_IDS.ALL;
	}

	const activeIds = new Set(state.bookmarks.map((bookmark) => bookmark.id));
	for (const selectedId of Array.from(state.selectedBookmarkIds)) {
		if (!activeIds.has(selectedId)) {
			state.selectedBookmarkIds.delete(selectedId);
		}
	}

	if (state.previewBookmarkId && !activeIds.has(state.previewBookmarkId)) {
		state.previewBookmarkId = null;
	}

	if (state.mode === 'full' && !isTrashViewActive(state) && !state.previewBookmarkId) {
		const visible = getFilteredActiveBookmarks(state);
		if (visible.length > 0) {
			state.previewBookmarkId = visible[0].id;
		}
	}
}

/** Filters active bookmarks by category and (in Full mode) by live search across filename, code, tags, and note. */
export function getFilteredActiveBookmarks(state: BookmarksClientState): BookmarkItem[] {
	const query = state.mode === 'full' ? state.searchQuery.trim().toLowerCase() : '';
	const filterCategoryId =
		state.categoryFilter !== BOOKMARKS_FILTER_IDS.ALL &&
		state.categoryFilter !== BOOKMARKS_FILTER_IDS.TRASH
			? state.categoryFilter
			: null;

	return state.bookmarks.filter((bookmark) => {
		if (filterCategoryId && bookmark.categoryId !== filterCategoryId) {
			return false;
		}
		if (!query) {
			return true;
		}
		if (bookmark.fileName.toLowerCase().includes(query)) {
			return true;
		}
		if (bookmark.note.toLowerCase().includes(query)) {
			return true;
		}
		if (bookmark.tags.some((tag) => tag.toLowerCase().includes(query))) {
			return true;
		}
		return bookmark.lines.some((line) => line.toLowerCase().includes(query));
	});
}

/** Filters trashed bookmarks by live search query when inspecting Trash in Full mode. */
export function getFilteredTrashedBookmarks(state: BookmarksClientState): TrashedBookmarkItem[] {
	const query = state.searchQuery.trim().toLowerCase();
	if (!query) {
		return [...state.trashedBookmarks];
	}
	return state.trashedBookmarks.filter((bookmark) => {
		if (bookmark.fileName.toLowerCase().includes(query)) {
			return true;
		}
		if (bookmark.note.toLowerCase().includes(query)) {
			return true;
		}
		if (bookmark.tags.some((tag) => tag.toLowerCase().includes(query))) {
			return true;
		}
		return bookmark.lines.some((line) => line.toLowerCase().includes(query));
	});
}

/** Groups bookmarks under their matching categories in category declaration order, omitting empty buckets unless explicitly filtered. */
export function groupBookmarksByCategory(
	categories: readonly BookmarkCategory[],
	bookmarks: readonly BookmarkItem[],
	explicitCategoryId?: string | null
): CategoryBookmarkGroup[] {
	const buckets = new Map<string, BookmarkItem[]>();
	for (const category of categories) {
		buckets.set(category.id, []);
	}

	const fallbackId = categories[0]?.id;
	for (const bookmark of bookmarks) {
		const list = buckets.get(bookmark.categoryId) ?? (fallbackId ? buckets.get(fallbackId) : undefined);
		if (list) {
			list.push(bookmark);
		}
	}

	const groups: CategoryBookmarkGroup[] = [];
	for (const category of categories) {
		const items = buckets.get(category.id) ?? [];
		if (items.length > 0 || (explicitCategoryId && category.id === explicitCategoryId)) {
			groups.push({ category, bookmarks: items });
		}
	}
	return groups;
}

/** Groups bookmarks by full file path in first-seen order. */
export function groupBookmarksByFile(bookmarks: readonly BookmarkItem[]): FileBookmarkGroup[] {
	const map = new Map<string, BookmarkItem[]>();
	for (const bookmark of bookmarks) {
		const existing = map.get(bookmark.fileName);
		if (existing) {
			existing.push(bookmark);
		} else {
			map.set(bookmark.fileName, [bookmark]);
		}
	}
	return Array.from(map.entries()).map(([fileName, items]) => ({
		fileName,
		bookmarks: items,
	}));
}
