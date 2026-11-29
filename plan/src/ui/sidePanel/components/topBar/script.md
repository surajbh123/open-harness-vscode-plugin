# `src/ui/sidePanel/components/topBar/script.ts`

## Purpose
Generates the nonce-protected `<script>` tags that bootstrap initial configuration and icon data for `topBar` and load the external webview script (`dist/webview/topBar/client.js`).

## Exports
- `getTopBarScript(webview: vscode.Webview, extensionUri: vscode.Uri, nonce: string, initialConfig?: TopBarConfig): string` — resolves `dist/webview/topBar/client.js` via `webview.asWebviewUri`, serializes `{ config: initialConfig, icons: TOP_BAR_ICONS }` safely onto `window.__hkTopBarBootstrap`, and returns the inline bootstrap `<script nonce="...">` tag followed by `<script nonce="..." src="..."></script>`.
