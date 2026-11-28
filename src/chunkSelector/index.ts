import * as vscode from 'vscode';
import { LineStore } from '../stateStore/lineStore';
import {
	STORE_SELECTED_LINES_COMMAND,
	createStoreSelectedLinesHandler,
} from './storeSelectedLines';

export { LineStore, SelectedLineChunk } from '../stateStore/lineStore';
export { STORE_SELECTED_LINES_COMMAND } from './storeSelectedLines';

/**
 * Wires up the chunk selector feature by creating a session-scoped {@link LineStore} and
 * registering {@link STORE_SELECTED_LINES_COMMAND} with `vscode.commands.registerCommand`
 * using {@link createStoreSelectedLinesHandler}. Pushes the command disposable onto
 * `context.subscriptions` for automatic disposal and returns the store so other modules
 * can read captured chunks.
 *
 * @example
 * const lineStore = registerChunkSelector(context);
 * console.log(lineStore.getChunks());
 *
 * @see {@link LineStore}
 */
export function registerChunkSelector(context: vscode.ExtensionContext): LineStore {
	const lineStore = new LineStore();

	const disposable = vscode.commands.registerCommand(
		STORE_SELECTED_LINES_COMMAND,
		createStoreSelectedLinesHandler(lineStore)
	);

	context.subscriptions.push(disposable);

	return lineStore;
}
