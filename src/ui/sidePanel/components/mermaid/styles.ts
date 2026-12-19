import * as vscode from 'vscode';

/** Emits the `<link>` stylesheet tag for the bundled `mermaid` side-panel component styles. */
export function getMermaidStyles(
	webview: vscode.Webview,
	extensionUri: vscode.Uri
): string {
	const styleUri = webview.asWebviewUri(
		vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'mermaid', 'styles.css')
	);
	return `<link rel="stylesheet" href="${styleUri}" />`;
}
