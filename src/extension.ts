// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import { registerChunkSelector } from './chunkSelector';
import { COMMANDS, LOG_SCOPES, UI_TEXT } from './constants';
import { registerLauncher } from './ui/launcher';
import { openSidePanel, registerSidePanel } from './ui/sidePanel';
import { initLogger, logger } from './utils/logger/logger';

/**
 * Bootstraps the Zolari extension when VS Code activates it for the first time.
 * Calls {@link initLogger} before registering commands via `vscode.commands.registerCommand`,
 * registering the Secondary Side Bar view via {@link registerSidePanel}, wiring up
 * {@link registerChunkSelector} with the side panel's chat selection and bookmark stores,
 * and setting up the plugin launcher UI via {@link registerLauncher}, attaching all
 * disposables to `context.subscriptions` for automatic cleanup on unload.
 *
 * @example
 * activate(context);
 *
 * @see https://code.visualstudio.com/api/references/activation-events
 */
export function activate(context: vscode.ExtensionContext) {
	initLogger(context);
	logger.info(LOG_SCOPES.EXTENSION, 'Zolari extension activated');

	// The command has been defined in the package.json file
	// Now provide the implementation of the command with registerCommand
	// The commandId parameter must match the command field in package.json
	const disposable = vscode.commands.registerCommand(COMMANDS.HELLO_WORLD, () => {
		// The code you place here will be executed every time your command is executed
		// Display a message box to the user
		vscode.window.showInformationMessage(UI_TEXT.HELLO_WORLD_MESSAGE);
	});

	context.subscriptions.push(disposable);

	const sidePanelProvider = registerSidePanel(context);
	registerChunkSelector(context, {
		chatSelectionStore: sidePanelProvider.getChatSelectionStore(),
		bookmarkStore: sidePanelProvider.getBookmarkStore(),
		onAddToChat: async (chunks) => {
			await openSidePanel();
			sidePanelProvider.addLineChunksToContext(chunks, true);
		},
		onAddToBookmarks: async () => {
			await openSidePanel();
			sidePanelProvider.syncBookmarks(true);
		},
	});
	registerLauncher(context);
}

/** Cleans up resources when VS Code deactivates the Zolari extension. */
export function deactivate() {}
