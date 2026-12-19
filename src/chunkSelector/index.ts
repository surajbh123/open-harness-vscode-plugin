import * as vscode from 'vscode';
import { BookmarkStore } from '../stateStore/bookmarkStore';
import { LineStore } from '../stateStore/lineStore';
import {
	ADD_SELECTION_TO_BOOKMARKS_COMMAND,
	ADD_SELECTION_TO_CHAT_COMMAND,
	OnChunksAddedCallback,
	createAddSelectionToBookmarksHandler,
	createAddSelectionToChatHandler,
} from './storeSelectedLines';

export { BookmarkItem, BookmarkStore } from '../stateStore/bookmarkStore';
export { LineStore, SelectedLineChunk } from '../stateStore/lineStore';
export {
	ADD_SELECTION_TO_BOOKMARKS_COMMAND,
	ADD_SELECTION_TO_CHAT_COMMAND,
	OnChunksAddedCallback,
	SelectionStore,
	SelectionStoreProvider,
	SelectionTarget,
	extractSelectedLineChunks,
} from './storeSelectedLines';

export interface ChunkSelectorOptions {
	chatSelectionStore?: LineStore;
	/** Optional dynamic getter resolving the currently active conversation's {@link LineStore}. */
	getChatSelectionStore?: () => LineStore;
	bookmarkStore?: BookmarkStore;
	onAddToChat?: OnChunksAddedCallback;
	onAddToBookmarks?: OnChunksAddedCallback;
}

export interface ChunkSelectorStores {
	chatSelectionStore: LineStore;
	bookmarkStore: BookmarkStore;
}

/**
 * Wires up the chunk selector feature by registering {@link ADD_SELECTION_TO_CHAT_COMMAND}
 * and {@link ADD_SELECTION_TO_BOOKMARKS_COMMAND} with `vscode.commands.registerCommand`.
 * Uses provided {@link LineStore} / {@link BookmarkStore} instances or creates session-scoped
 * defaults, attaches all disposables to `context.subscriptions`, and returns both stores.
 *
 * @example
 * const { chatSelectionStore, bookmarkStore } = registerChunkSelector(context, {
 * 	onAddToChat: () => sidePanel.syncChatSelections(true),
 * 	onAddToBookmarks: () => sidePanel.syncBookmarks(true),
 * });
 *
 * @see {@link LineStore}
 * @see {@link BookmarkStore}
 */
export function registerChunkSelector(
	context: vscode.ExtensionContext,
	options: ChunkSelectorOptions = {}
): ChunkSelectorStores {
	const chatSelectionStore = options.chatSelectionStore ?? new LineStore();
	const chatSelectionProvider = options.getChatSelectionStore ?? chatSelectionStore;
	const bookmarkStore = options.bookmarkStore ?? new BookmarkStore();

	const addToChatDisposable = vscode.commands.registerCommand(
		ADD_SELECTION_TO_CHAT_COMMAND,
		createAddSelectionToChatHandler(chatSelectionProvider, options.onAddToChat)
	);

	const addToBookmarksDisposable = vscode.commands.registerCommand(
		ADD_SELECTION_TO_BOOKMARKS_COMMAND,
		createAddSelectionToBookmarksHandler(bookmarkStore, options.onAddToBookmarks)
	);

	context.subscriptions.push(addToChatDisposable, addToBookmarksDisposable);

	return {
		chatSelectionStore,
		bookmarkStore,
	};
}
