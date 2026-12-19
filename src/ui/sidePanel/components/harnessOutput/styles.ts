import * as vscode from 'vscode';

/** Emits the `<link>` stylesheet tag for the bundled `harnessOutput` side-panel component styles. */
export function getHarnessOutputStyles(
	webview: vscode.Webview,
	extensionUri: vscode.Uri
): string {
	const styleUri = webview.asWebviewUri(
		vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'harnessOutput', 'styles.css')
	);
	return `<link rel="stylesheet" href="${styleUri}" />`;
}
