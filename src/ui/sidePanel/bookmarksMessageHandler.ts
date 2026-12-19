import * as crypto from 'crypto';
import { LOG_SCOPES } from '../../constants';
import type { BookmarkItem } from '../../stateStore/bookmarkTypes';
import type { BookmarkStore } from '../../stateStore/bookmarkStore';
import type { LineStore, SelectedLineChunk } from '../../stateStore/lineStore';
import { logger } from '../../utils/logger/logger';
import type { BookmarksWebviewToExtensionMessage } from './components/bookmarks';

/** Dependencies required to process bookmark webview messages on the extension host. */
export interface BookmarksMessageHandlerContext {
	bookmarkStore: BookmarkStore;
	chatSelectionStore: LineStore;
	addLineChunksToContext?: (chunks: readonly SelectedLineChunk[], focusChatTab: boolean) => void;
	syncBookmarks: () => void;
	syncChatSelections: (focusChatTab: boolean) => void;
	shouldFocusChatOnAdd: () => boolean;
	openFileInEditor: (fileName: string) => Promise<void>;
}

/** Converts a stored bookmark (including its optional note and language ID) into a chat selection chunk. */
function toChatSelectionChunk(bookmark: BookmarkItem): SelectedLineChunk {
	const trimmedNote = bookmark.note.trim();
	return {
		id: crypto.randomUUID(),
		fileName: bookmark.fileName,
		startLine: bookmark.startLine,
		endLine: bookmark.endLine,
		lines: [...bookmark.lines],
		...(bookmark.languageId ? { languageId: bookmark.languageId } : {}),
		...(trimmedNote ? { note: trimmedNote } : {}),
	};
}

/**
 * Handles all bookmarks-specific webview messages (`createCategory`, `setActiveCategory`,
 * `deleteCategory`, `removeBookmark`, `clearBookmarks`, `restoreBookmark`,
 * `restoreAllFromTrash`, `updateBookmarkNote`, `addBookmarkTag`, `removeBookmarkTag`,
 * `moveBookmarkToCategory`, `addBookmarkToChat`, `addBookmarksToChat`, `openFile`).
 * Returns `true` when the message was handled by this module.
 */
export function handleBookmarksWebviewMessage(
	message: BookmarksWebviewToExtensionMessage,
	ctx: BookmarksMessageHandlerContext
): boolean {
	switch (message.type) {
		case 'createCategory': {
			if (ctx.bookmarkStore.createCategory(message.name, message.setActive ?? true)) {
				ctx.syncBookmarks();
			}
			return true;
		}
		case 'setActiveCategory': {
			if (ctx.bookmarkStore.setActiveCategory(message.categoryId)) {
				ctx.syncBookmarks();
			}
			return true;
		}
		case 'deleteCategory': {
			if (ctx.bookmarkStore.deleteCategory(message.categoryId)) {
				ctx.syncBookmarks();
			}
			return true;
		}
		case 'removeBookmark': {
			if (ctx.bookmarkStore.removeBookmark(message.bookmarkId)) {
				ctx.syncBookmarks();
			}
			return true;
		}
		case 'clearBookmarks': {
			if (ctx.bookmarkStore.clearBookmarks(message.categoryId) > 0) {
				ctx.syncBookmarks();
			}
			return true;
		}
		case 'restoreBookmark': {
			if (ctx.bookmarkStore.restoreBookmark(message.bookmarkId)) {
				ctx.syncBookmarks();
			}
			return true;
		}
		case 'restoreAllFromTrash': {
			if (ctx.bookmarkStore.restoreAllFromTrash() > 0) {
				ctx.syncBookmarks();
			}
			return true;
		}
		case 'updateBookmarkNote': {
			if (ctx.bookmarkStore.updateBookmarkNote(message.bookmarkId, message.note)) {
				ctx.syncBookmarks();
			}
			return true;
		}
		case 'addBookmarkTag': {
			if (ctx.bookmarkStore.addBookmarkTag(message.bookmarkId, message.tag)) {
				ctx.syncBookmarks();
			}
			return true;
		}
		case 'removeBookmarkTag': {
			if (ctx.bookmarkStore.removeBookmarkTag(message.bookmarkId, message.tag)) {
				ctx.syncBookmarks();
			}
			return true;
		}
		case 'moveBookmarkToCategory': {
			if (ctx.bookmarkStore.moveBookmarkToCategory(message.bookmarkId, message.categoryId)) {
				ctx.syncBookmarks();
			}
			return true;
		}
		case 'addBookmarkToChat': {
			const bookmark = ctx.bookmarkStore.getBookmark(message.bookmarkId);
			if (bookmark) {
				const chunk = toChatSelectionChunk(bookmark);
				ctx.chatSelectionStore.addChunks([chunk]);
				logger.debug(LOG_SCOPES.SIDE_PANEL, 'Added bookmark to chat', () => ({
					bookmarkId: bookmark.id,
					fileName: bookmark.fileName,
					startLine: bookmark.startLine,
					endLine: bookmark.endLine,
				}));
				if (ctx.addLineChunksToContext) {
					ctx.addLineChunksToContext([chunk], ctx.shouldFocusChatOnAdd());
				} else {
					ctx.syncChatSelections(ctx.shouldFocusChatOnAdd());
				}
			}
			return true;
		}
		case 'addBookmarksToChat': {
			const bookmarks = ctx.bookmarkStore.getBookmarksByIds(message.bookmarkIds);
			if (bookmarks.length > 0) {
				const chunks = bookmarks.map(toChatSelectionChunk);
				ctx.chatSelectionStore.addChunks(chunks);
				logger.debug(LOG_SCOPES.SIDE_PANEL, 'Added bookmarks batch to chat', () => ({
					count: chunks.length,
				}));
				if (ctx.addLineChunksToContext) {
					ctx.addLineChunksToContext(chunks, ctx.shouldFocusChatOnAdd());
				} else {
					ctx.syncChatSelections(ctx.shouldFocusChatOnAdd());
				}
			}
			return true;
		}
		case 'openFile': {
			void ctx.openFileInEditor(message.fileName).catch((error: unknown) => {
				logger.error(LOG_SCOPES.SIDE_PANEL, 'Failed to open bookmark file', () => ({
					fileName: message.fileName,
					error,
				}));
			});
			return true;
		}
		default:
			return false;
	}
}
