import * as vscode from 'vscode';
import { LineStore, SelectedLineChunk } from '../stateStore/lineStore';
import { logger } from '../utils/logger/logger';

export const STORE_SELECTED_LINES_COMMAND = 'HarnessKit.storeSelectedLines';

/**
 * Builds the VS Code command callback that reads non-empty selections from
 * `vscode.window.activeTextEditor` and appends them as 1-based {@link SelectedLineChunk}
 * entries into the provided {@link LineStore}. Excludes a trailing line when a multi-line
 * selection ends at column 0 so full-line selections do not include the next untouched
 * line, then logs via {@link logger} and notifies the user with
 * `vscode.window.showInformationMessage` or `vscode.window.showErrorMessage`.
 *
 * @example
 * const lineStore = new LineStore();
 * vscode.commands.registerCommand(
 * 	STORE_SELECTED_LINES_COMMAND,
 * 	createStoreSelectedLinesHandler(lineStore)
 * );
 *
 * @see https://code.visualstudio.com/api/references/vscode-api#Selection
 */
export function createStoreSelectedLinesHandler(lineStore: LineStore): () => void {
	return () => {
		try {
			const editor = vscode.window.activeTextEditor;
			if (!editor) {
				logger.warn('chunkSelector', 'Command triggered without an active text editor');
				return;
			}

			const nonEmptySelections = editor.selections.filter((selection) => !selection.isEmpty);
			if (nonEmptySelections.length === 0) {
				logger.debug('chunkSelector', 'No non-empty selections found');
				vscode.window.showInformationMessage('No lines selected to store.');
				return;
			}

			const { document } = editor;
			const newChunks: SelectedLineChunk[] = [];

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

				newChunks.push({
					fileName: document.fileName,
					startLine: startLineIndex + 1,
					endLine: endLineIndex + 1,
					lines,
				});
			}

			const totalChunks = lineStore.addChunks(newChunks);
			const addedLineCount = newChunks.reduce((sum, chunk) => sum + chunk.lines.length, 0);

			logger.info('chunkSelector', 'Stored selected lines', lineStore.getChunks());

			vscode.window.showInformationMessage(
				`Stored ${addedLineCount} line(s) (Total stored chunks: ${totalChunks}).`
			);
		} catch (error) {
			logger.error('chunkSelector', 'Failed to store selected lines', error);
			vscode.window.showErrorMessage('Failed to store selected lines.');
		}
	};
}
