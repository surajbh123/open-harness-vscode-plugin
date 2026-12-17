import { UI_TEXT } from '../../../../constants';
import type {
	BookmarkCategory,
	BookmarkItem,
	TrashedBookmarkItem,
} from '../../../../stateStore/bookmarkTypes';

/** Display mode of the side panel Bookmarks view (`hidden`, half-height `split`, or `full`). */
export type BookmarksViewMode = 'hidden' | 'split' | 'full';

/** List grouping mode in the independent Full Bookmarks window (`file` or flat `none`). */
export type BookmarksGroupBy = 'file' | 'none';

export interface BookmarksConfig {
	title: string;
	fullTitle: string;
	newCategoryLabel: string;
	newCategoryPlaceholder: string;
	clearAllLabel: string;
	clearAllTooltip: string;
	restoreAllLabel: string;
	restoreAllTooltip: string;
	searchPlaceholder: string;
	allCategoriesLabel: string;
	trashLabel: string;
	activeCategoryLabel: string;
	activeCategoryHint: string;
	setActiveLabel: string;
	activeBadgeLabel: string;
	groupByFileLabel: string;
	groupByNoneLabel: string;
	jumpToFileLabel: string;
	jumpToLineLabel: string;
	emptyStateText: string;
	emptyFilteredText: string;
	emptyTrashText: string;
	addToChatLabel: string;
	addToChatTooltip: string;
	removeTooltip: string;
	restoreLabel: string;
	restoreTooltip: string;
	previewTitle: string;
	previewEmptyText: string;
	notePlaceholder: string;
	openInEditorLabel: string;
	sendSelectedLabel: string;
}

export type BookmarksWebviewToExtensionMessage =
	| {
		type: 'createCategory';
		name: string;
		setActive?: boolean;
	}
	| {
		type: 'setActiveCategory';
		categoryId: string;
	}
	| {
		type: 'deleteCategory';
		categoryId: string;
	}
	| {
		type: 'removeBookmark';
		bookmarkId: string;
	}
	| {
		type: 'clearBookmarks';
		categoryId?: string;
	}
	| {
		type: 'restoreBookmark';
		bookmarkId: string;
	}
	| {
		type: 'restoreAllFromTrash';
	}
	| {
		type: 'updateBookmarkNote';
		bookmarkId: string;
		note: string;
	}
	| {
		type: 'addBookmarkTag';
		bookmarkId: string;
		tag: string;
	}
	| {
		type: 'removeBookmarkTag';
		bookmarkId: string;
		tag: string;
	}
	| {
		type: 'moveBookmarkToCategory';
		bookmarkId: string;
		categoryId: string;
	}
	| {
		type: 'addBookmarkToChat';
		bookmarkId: string;
	}
	| {
		type: 'addBookmarksToChat';
		bookmarkIds: string[];
	}
	| {
		type: 'openSelection';
		fileName: string;
		startLine: number;
		endLine: number;
	}
	| {
		type: 'openFile';
		fileName: string;
	};

export type BookmarksExtensionToWebviewMessage =
	| {
		type: 'syncBookmarks';
		bookmarks: readonly BookmarkItem[];
		trashedBookmarks: readonly TrashedBookmarkItem[];
		categories: readonly BookmarkCategory[];
		activeCategoryId: string;
	}
	| { type: 'updateBookmarksConfig'; config: BookmarksConfig };

export const DEFAULT_BOOKMARKS_CONFIG: BookmarksConfig = {
	title: UI_TEXT.BOOKMARKS_TITLE,
	fullTitle: UI_TEXT.BOOKMARKS_FULL_TITLE,
	newCategoryLabel: UI_TEXT.BOOKMARKS_NEW_CATEGORY_LABEL,
	newCategoryPlaceholder: UI_TEXT.BOOKMARKS_NEW_CATEGORY_PLACEHOLDER,
	clearAllLabel: UI_TEXT.BOOKMARKS_CLEAR_ALL,
	clearAllTooltip: UI_TEXT.BOOKMARKS_CLEAR_ALL_TOOLTIP,
	restoreAllLabel: UI_TEXT.BOOKMARKS_RESTORE_ALL,
	restoreAllTooltip: UI_TEXT.BOOKMARKS_RESTORE_ALL_TOOLTIP,
	searchPlaceholder: UI_TEXT.BOOKMARKS_SEARCH_PLACEHOLDER,
	allCategoriesLabel: UI_TEXT.BOOKMARKS_ALL_CATEGORIES_LABEL,
	trashLabel: UI_TEXT.BOOKMARKS_TRASH_LABEL,
	activeCategoryLabel: UI_TEXT.BOOKMARKS_ACTIVE_CATEGORY_LABEL,
	activeCategoryHint: UI_TEXT.BOOKMARKS_ACTIVE_CATEGORY_HINT,
	setActiveLabel: UI_TEXT.BOOKMARKS_SET_ACTIVE_LABEL,
	activeBadgeLabel: UI_TEXT.BOOKMARKS_ACTIVE_BADGE_LABEL,
	groupByFileLabel: UI_TEXT.BOOKMARKS_GROUP_BY_FILE,
	groupByNoneLabel: UI_TEXT.BOOKMARKS_GROUP_BY_NONE,
	jumpToFileLabel: UI_TEXT.BOOKMARKS_JUMP_TO_FILE_LABEL,
	jumpToLineLabel: UI_TEXT.BOOKMARKS_JUMP_TO_LINE_LABEL,
	emptyStateText: UI_TEXT.BOOKMARKS_EMPTY,
	emptyFilteredText: UI_TEXT.BOOKMARKS_EMPTY_FILTERED,
	emptyTrashText: UI_TEXT.BOOKMARKS_EMPTY_TRASH,
	addToChatLabel: UI_TEXT.BOOKMARK_ADD_TO_CHAT_LABEL,
	addToChatTooltip: UI_TEXT.BOOKMARK_ADD_TO_CHAT_TOOLTIP,
	removeTooltip: UI_TEXT.BOOKMARK_REMOVE_TOOLTIP,
	restoreLabel: UI_TEXT.BOOKMARK_RESTORE_LABEL,
	restoreTooltip: UI_TEXT.BOOKMARK_RESTORE_TOOLTIP,
	previewTitle: UI_TEXT.BOOKMARK_PREVIEW_TITLE,
	previewEmptyText: UI_TEXT.BOOKMARK_PREVIEW_EMPTY,
	notePlaceholder: UI_TEXT.BOOKMARK_NOTE_PLACEHOLDER,
	openInEditorLabel: UI_TEXT.BOOKMARK_OPEN_IN_EDITOR_LABEL,
	sendSelectedLabel: UI_TEXT.BOOKMARK_SEND_SELECTED_LABEL,
};
