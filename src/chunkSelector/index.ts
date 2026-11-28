import * as vscode from 'vscode';
import { LineStore } from './lineStore';
import {
	STORE_SELECTED_LINES_COMMAND,
	createStoreSelectedLinesHandler,
} from './storeSelectedLines';

export { LineStore, SelectedLineChunk } from './lineStore';
export { STORE_SELECTED_LINES_COMMAND } from './storeSelectedLines';

export function registerChunkSelector(context: vscode.ExtensionContext): LineStore {
	const lineStore = new LineStore();

	const disposable = vscode.commands.registerCommand(
		STORE_SELECTED_LINES_COMMAND,
		createStoreSelectedLinesHandler(lineStore)
	);

	context.subscriptions.push(disposable);

	return lineStore;
}
