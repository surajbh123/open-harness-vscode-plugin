import * as vscode from 'vscode';

/** Returns a `<link>` tag loading the bundled `dist/webview/topBar/styles.css` stylesheet. */
export function getTopBarStyles(
	webview: vscode.Webview,
	extensionUri: vscode.Uri
): string {
	const styleUri = webview.asWebviewUri(
		vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'topBar', 'styles.css')
	);
	return `<link rel="stylesheet" href="${styleUri}" />`;
}
