import * as vscode from 'vscode';

/** Returns a `<link>` tag loading the bundled `dist/webview/promptInput/styles.css` stylesheet. */
export function getPromptInputStyles(
	webview: vscode.Webview,
	extensionUri: vscode.Uri
): string {
	const styleUri = webview.asWebviewUri(
		vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'promptInput', 'styles.css')
	);
	return `<link rel="stylesheet" href="${styleUri}" />`;
}
