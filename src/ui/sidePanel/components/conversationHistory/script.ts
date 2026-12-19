import * as vscode from 'vscode';
import {
	ConversationHistoryConfig,
	DEFAULT_CONVERSATION_HISTORY_CONFIG,
} from './config';

/** Serializes JSON safely for embedding inside an inline `<script>` tag. */
function serializeForScript(value: unknown): string {
	return JSON.stringify(value)
		.replace(/</g, '\\u003c')
		.replace(/>/g, '\\u003e')
		.replace(/&/g, '\\u0026')
		.replace(/\u2028/g, '\\u2028')
		.replace(/\u2029/g, '\\u2029');
}

/**
 * Generates nonce-protected `<script>` tags bootstrapping Conversation History config
 * and loading `dist/webview/conversationHistory/client.js`.
 */
export function getConversationHistoryScript(
	webview: vscode.Webview,
	extensionUri: vscode.Uri,
	nonce: string,
	initialConfig: ConversationHistoryConfig = DEFAULT_CONVERSATION_HISTORY_CONFIG
): string {
	const scriptUri = webview.asWebviewUri(
		vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'conversationHistory', 'client.js')
	);
	const serializedBootstrap = serializeForScript({
		config: initialConfig,
	});

	return `<script nonce="${nonce}">window.__hkConversationHistoryBootstrap = ${serializedBootstrap};</script>
	<script nonce="${nonce}" src="${scriptUri}"></script>`;
}
