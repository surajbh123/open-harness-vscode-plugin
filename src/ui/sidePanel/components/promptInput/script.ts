import * as vscode from 'vscode';
import { DEFAULT_PROMPT_INPUT_CONFIG, PromptInputConfig } from './config';
import { PROMPT_INPUT_ICONS } from './icons';

/** Serializes JSON safely for embedding inside an inline `<script>` tag. */
function serializeForScript(value: unknown): string {
	return JSON.stringify(value)
		.replace(/</g, '\\u003c')
		.replace(/>/g, '\\u003e')
		.replace(/&/g, '\\u0026');
}

/**
 * Generates the nonce-protected `<script>` tags that bootstrap initial configuration and
 * icon data for the prompt composer and load the bundled `dist/webview/promptInput/client.js`
 * script via `webview.asWebviewUri`.
 *
 * @example
 * const scriptTags = getPromptInputScript(webview, extensionUri, nonce, DEFAULT_PROMPT_INPUT_CONFIG);
 */
export function getPromptInputScript(
	webview: vscode.Webview,
	extensionUri: vscode.Uri,
	nonce: string,
	initialConfig: PromptInputConfig = DEFAULT_PROMPT_INPUT_CONFIG
): string {
	const scriptUri = webview.asWebviewUri(
		vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'promptInput', 'client.js')
	);
	const serializedBootstrap = serializeForScript({
		config: initialConfig,
		icons: PROMPT_INPUT_ICONS,
	});

	return `<script nonce="${nonce}">window.__hkPromptInputBootstrap = ${serializedBootstrap};</script>
	<script nonce="${nonce}" src="${scriptUri}"></script>`;
}
