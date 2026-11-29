# `src/ui/sidePanel/components/promptInput/script.ts`

## Purpose
Generates the nonce-protected `<script>` tags that bootstrap initial configuration and icon data for `promptInput` and load the external webview script (`dist/webview/promptInput/client.js`).

## Exports
- `getPromptInputScript(webview: vscode.Webview, extensionUri: vscode.Uri, nonce: string, initialConfig?: PromptInputConfig): string` — resolves `dist/webview/promptInput/client.js` via `webview.asWebviewUri`, serializes `{ config: initialConfig, icons: PROMPT_INPUT_ICONS }` safely onto `window.__hkPromptInputBootstrap`, and returns the inline bootstrap `<script nonce="...">` tag followed by `<script nonce="..." src="..."></script>`.
