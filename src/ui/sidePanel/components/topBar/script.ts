import * as vscode from 'vscode';
import { DEFAULT_TOP_BAR_CONFIG, TopBarConfig } from './config';
import { TOP_BAR_ICONS } from './icons';

/** Serializes JSON safely for embedding inside an inline `<script>` tag. */
function serializeForScript(value: unknown): string {
	return JSON.stringify(value)
		.replace(/</g, '\\u003c')
		.replace(/>/g, '\\u003e')
		.replace(/&/g, '\\u0026');
}

/**
 * Generates the nonce-protected `<script>` tags that bootstrap initial configuration and
 * icon data for the top bar and load the bundled `dist/webview/topBar/client.js` script
 * via `webview.asWebviewUri`.
 *
 * @example
 * const scriptTags = getTopBarScript(webview, extensionUri, nonce, DEFAULT_TOP_BAR_CONFIG);
 */
export function getTopBarScript(
	webview: vscode.Webview,
	extensionUri: vscode.Uri,
	nonce: string,
	initialConfig: TopBarConfig = DEFAULT_TOP_BAR_CONFIG
): string {
	const scriptUri = webview.asWebviewUri(
		vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'topBar', 'client.js')
	);
	const serializedBootstrap = serializeForScript({
		config: initialConfig,
		icons: TOP_BAR_ICONS,
	});

	return `<script nonce="${nonce}">window.__hkTopBarBootstrap = ${serializedBootstrap};</script>
	<script nonce="${nonce}" src="${scriptUri}"></script>`;
}
