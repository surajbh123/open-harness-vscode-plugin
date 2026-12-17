# `src/ui/sidePanel/components/bookmarks/script.ts`

## Purpose
Generates the nonce-protected `<script>` tags that bootstrap initial configuration for the `bookmarks` component and load the external webview script (`dist/webview/bookmarks/client.js`).

## Exports
- `getBookmarksScript(webview: vscode.Webview, extensionUri: vscode.Uri, nonce: string, initialConfig?: BookmarksConfig): string` — resolves `dist/webview/bookmarks/client.js` via `webview.asWebviewUri`, serializes `{ config: initialConfig }` safely onto `window.__hkBookmarksBootstrap`, and returns the inline bootstrap `<script nonce="...">` tag followed by `<script nonce="..." src="..."></script>`.

## Internal Helpers
- `serializeForScript(value: unknown): string` — escapes `<`, `>`, and `&` in serialized JSON for safe embedding inside an inline `<script>` tag.
