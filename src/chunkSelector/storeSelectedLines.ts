import * as crypto from 'crypto';
import * as vscode from 'vscode';
import {
	COMMANDS,
	LOG_SCOPES,
	SELECTION_TARGETS,
	SELECTION_TARGET_LABELS,
	SelectionTarget,
} from '../constants';
import { BookmarkStore } from '../stateStore/bookmarkStore';
import { LineStore, SelectedLineChunk } from '../stateStore/lineStore';
import { logger } from '../utils/logger/logger';

export const ADD_SELECTION_TO_CHAT_COMMAND = COMMANDS.ADD_SELECTION_TO_CHAT;
export const ADD_SELECTION_TO_BOOKMARKS_COMMAND = COMMANDS.ADD_SELECTION_TO_BOOKMARKS;

export type { SelectionTarget };
export type OnChunksAddedCallback = (chunks: SelectedLineChunk[]) => void | Promise<void>;

/**
 * Extracts all non-empty selections from the given text editor as 1-based
 * {@link SelectedLineChunk} entries. Excludes a trailing line when a multi-line
 * selection ends at column 0 so full-line selections do not include the next
 * untouched line.
 */
export function extractSelectedLineChunks(editor: vscode.TextEditor): SelectedLineChunk[] {
	const nonEmptySelections = editor.selections.filter((selection) => !selection.isEmpty);
	if (nonEmptySelections.length === 0) {
		return [];
	}

	const { document } = editor;
	const chunks: SelectedLineChunk[] = [];

	for (const selection of nonEmptySelections) {
		const startLineIndex = selection.start.line;
		let endLineIndex = selection.end.line;

		if (endLineIndex > startLineIndex && selection.end.character === 0) {
			endLineIndex -= 1;
		}

		const lines: string[] = [];
		for (let lineNumber = startLineIndex; lineNumber <= endLineIndex; lineNumber++) {
			lines.push(document.lineAt(lineNumber).text);
		}

		chunks.push({
			id: crypto.randomUUID(),
			fileName: document.fileName,
			startLine: startLineIndex + 1,
			endLine: endLineIndex + 1,
			lines,
			languageId: document.languageId,
		});
	}

	return chunks;
}

export type SelectionStore = LineStore | BookmarkStore;
export type SelectionStoreProvider<TStore extends SelectionStore = SelectionStore> =
	| TStore
	| (() => TStore);

/** Appends extracted chunks into either a {@link LineStore} or {@link BookmarkStore} and returns the updated item count. */
function appendChunksToStore(store: SelectionStore, chunks: SelectedLineChunk[]): number {
	return store instanceof BookmarkStore ? store.addBookmarks(chunks) : store.addChunks(chunks);
}

/**
 * Builds a VS Code command callback that captures non-empty selections from
 * `vscode.window.activeTextEditor`, appends them into the target {@link LineStore} or
 * {@link BookmarkStore}, invokes an optional callback to sync the Zolari UI, logs via
 * {@link logger}, and displays user feedback.
 *
 * @example
 * const bookmarkStore = new BookmarkStore();
 * vscode.commands.registerCommand(
 * 	ADD_SELECTION_TO_BOOKMARKS_COMMAND,
 * 	createSelectionActionHandler('bookmarks', bookmarkStore, () => sidePanel.syncBookmarks(true))
 * );
 *
 * @see https://code.visualstudio.com/api/references/vscode-api#Selection
 */
export function createSelectionActionHandler(
	target: SelectionTarget,
	store: SelectionStoreProvider,
	onChunksAdded?: OnChunksAddedCallback
): () => Promise<void> {
	const targetLabel = SELECTION_TARGET_LABELS[target];

	return async () => {
		try {
			const editor = vscode.window.activeTextEditor;
			if (!editor) {
				logger.warn(LOG_SCOPES.CHUNK_SELECTOR, 'Command triggered without an active text editor', () => ({
					target,
				}));
				return;
			}

			const newChunks = extractSelectedLineChunks(editor);
			if (newChunks.length === 0) {
				logger.debug(LOG_SCOPES.CHUNK_SELECTOR, 'No non-empty selections found', () => ({ target }));
				vscode.window.showInformationMessage(`No lines selected to add to ${targetLabel}.`);
				return;
			}

			const resolvedStore = typeof store === 'function' ? store() : store;
			const totalChunks = appendChunksToStore(resolvedStore, newChunks);
			const addedLineCount = newChunks.reduce((sum, chunk) => sum + chunk.lines.length, 0);

			if (onChunksAdded) {
				await onChunksAdded(newChunks);
			}

			logger.info(LOG_SCOPES.CHUNK_SELECTOR, () => `Added selected lines to ${targetLabel}`, () => ({
				target,
				addedLineCount,
				totalChunks,
				chunks: newChunks,
			}));

			vscode.window.showInformationMessage(
				`Added ${addedLineCount} line(s) to ${targetLabel}.`
			);
		} catch (error) {
			logger.error(LOG_SCOPES.CHUNK_SELECTOR, `Failed to add selected lines to ${targetLabel}`, error);
			vscode.window.showErrorMessage(`Failed to add selected lines to ${targetLabel}.`);
		}
	};
}

/** Builds the command handler for adding selected editor lines to Zolari Chat. */
export function createAddSelectionToChatHandler(
	lineStore: SelectionStoreProvider<LineStore>,
	onChunksAdded?: OnChunksAddedCallback
): () => Promise<void> {
	return createSelectionActionHandler(SELECTION_TARGETS.CHAT, lineStore, onChunksAdded);
}

/** Builds the command handler for adding selected editor lines to Zolari Bookmarks. */
export function createAddSelectionToBookmarksHandler(
	bookmarkStore: BookmarkStore,
	onChunksAdded?: OnChunksAddedCallback
): () => Promise<void> {
	return createSelectionActionHandler(SELECTION_TARGETS.BOOKMARKS, bookmarkStore, onChunksAdded);
}
