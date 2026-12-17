import { UI_TEXT } from '../../../../constants';
import { BookmarkItem } from '../../../../stateStore/bookmarkStore';

/** Display mode of the side panel Bookmarks view (`hidden`, half-height `split`, or `full`). */
export type BookmarksViewMode = 'hidden' | 'split' | 'full';

export interface BookmarksConfig {
	title: string;
	clearAllLabel: string;
	clearAllTooltip: string;
	emptyStateText: string;
	addToChatLabel: string;
	addToChatTooltip: string;
	removeTooltip: string;
}

export type BookmarksWebviewToExtensionMessage =
	| {
		type: 'removeBookmark';
		bookmarkId: string;
	}
	| {
		type: 'clearBookmarks';
	}
	| {
		type: 'addBookmarkToChat';
		bookmarkId: string;
	}
	| {
		type: 'openSelection';
		fileName: string;
		startLine: number;
		endLine: number;
	};

export type BookmarksExtensionToWebviewMessage =
	| { type: 'syncBookmarks'; bookmarks: readonly BookmarkItem[] }
	| { type: 'updateBookmarksConfig'; config: BookmarksConfig };

export const DEFAULT_BOOKMARKS_CONFIG: BookmarksConfig = {
	title: UI_TEXT.BOOKMARKS_TITLE,
	clearAllLabel: UI_TEXT.BOOKMARKS_CLEAR_ALL,
	clearAllTooltip: UI_TEXT.BOOKMARKS_CLEAR_ALL_TOOLTIP,
	emptyStateText: UI_TEXT.BOOKMARKS_EMPTY,
	addToChatLabel: UI_TEXT.BOOKMARK_ADD_TO_CHAT_LABEL,
	addToChatTooltip: UI_TEXT.BOOKMARK_ADD_TO_CHAT_TOOLTIP,
	removeTooltip: UI_TEXT.BOOKMARK_REMOVE_TOOLTIP,
};
