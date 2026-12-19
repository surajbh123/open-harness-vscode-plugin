import * as vscode from 'vscode';

/** Returns a `<link>` tag loading the bundled `dist/webview/conversationHistory/styles.css` stylesheet. */
export function getConversationHistoryStyles(
	webview: vscode.Webview,
	extensionUri: vscode.Uri
): string {
	const styleUri = webview.asWebviewUri(
		vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'conversationHistory', 'styles.css')
	);
	return `<link rel="stylesheet" href="${styleUri}" />`;
}
