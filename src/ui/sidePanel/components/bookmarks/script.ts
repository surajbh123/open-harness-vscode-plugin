import * as vscode from 'vscode';
import { BookmarksConfig, DEFAULT_BOOKMARKS_CONFIG } from './config';

/** Serializes JSON safely for embedding inside an inline `<script>` tag. */
function serializeForScript(value: unknown): string {
	return JSON.stringify(value)
		.replace(/</g, '\\u003c')
		.replace(/>/g, '\\u003e')
		.replace(/&/g, '\\u0026');
}

/**
 * Generates the nonce-protected `<script>` tags that bootstrap initial configuration for
 * the bookmarks component and load the bundled `dist/webview/bookmarks/client.js` script
 * via `webview.asWebviewUri`.
 *
 * @example
 * const scriptTags = getBookmarksScript(webview, extensionUri, nonce, DEFAULT_BOOKMARKS_CONFIG);
 */
export function getBookmarksScript(
	webview: vscode.Webview,
	extensionUri: vscode.Uri,
	nonce: string,
	initialConfig: BookmarksConfig = DEFAULT_BOOKMARKS_CONFIG
): string {
	const scriptUri = webview.asWebviewUri(
		vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'bookmarks', 'client.js')
	);
	const serializedBootstrap = serializeForScript({
		config: initialConfig,
	});

	return `<script nonce="${nonce}">window.__hkBookmarksBootstrap = ${serializedBootstrap};</script>
	<script nonce="${nonce}" src="${scriptUri}"></script>`;
}
