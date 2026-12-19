import * as vscode from 'vscode';

/** Escapes `<` characters so serialized JSON cannot prematurely close an inline `<script>` tag. */
function serializeForInlineScript(value: unknown): string {
	return JSON.stringify(value).replace(/</g, '\\u003c');
}

/**
 * Emits a tiny nonce-protected bootstrap script exposing the local `mermaid.min.js`
 * webview URI and CSP nonce so Mermaid is lazy-loaded only when a diagram is rendered.
 */
export function getMermaidScript(
	webview: vscode.Webview,
	extensionUri: vscode.Uri,
	nonce: string
): string {
	const mermaidScriptUri = webview
		.asWebviewUri(
			vscode.Uri.joinPath(extensionUri, 'dist', 'webview', 'mermaid', 'mermaid.min.js')
		)
		.toString();

	const payload = serializeForInlineScript({
		mermaidScriptUri,
		nonce,
	});

	return `<script nonce="${nonce}">window.__hkMermaidBootstrap = ${payload};</script>`;
}
