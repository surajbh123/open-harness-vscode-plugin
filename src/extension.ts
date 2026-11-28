// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import { registerChunkSelector } from './chunkSelector';
import { initLogger, logger } from './utils/logger';

// This method is called when your extension is activated
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {
	initLogger(context);
	logger.info('extension', 'JarvisChat extension activated');

	// The command has been defined in the package.json file
	// Now provide the implementation of the command with registerCommand
	// The commandId parameter must match the command field in package.json
	const disposable = vscode.commands.registerCommand('JarvisChat.helloWorld', () => {
		// The code you place here will be executed every time your command is executed
		// Display a message box to the user
		vscode.window.showInformationMessage('Hello World from JarvisChat!');
	});

	context.subscriptions.push(disposable);

	registerChunkSelector(context);
}

// This method is called when your extension is deactivated
export function deactivate() {}
