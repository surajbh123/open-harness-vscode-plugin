import * as vscode from 'vscode';

/** Returns a `<link>` tag loading the bundled `dist/webview/bookmarks/styles.css` stylesheet. */
export function getBookmarksStyles(
	webview: vscode.Webview,
	extensionUri: vscode.Uri
): string {
	const styleUri = webview.asWebviewUri(
		vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'bookmarks', 'styles.css')
	);
	return `<link rel="stylesheet" href="${styleUri}" />`;
}
