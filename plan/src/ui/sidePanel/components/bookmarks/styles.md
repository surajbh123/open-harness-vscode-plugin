# `src/ui/sidePanel/components/bookmarks/styles.ts` & `styles.css`

## Purpose
Provides self-contained, VS Code-themed CSS for the `bookmarks` side panel view in `styles.css` (bundled by `esbuild` to `dist/webview/bookmarks/styles.css`) and loads it via a `<link>` tag from `styles.ts`.

## Exports (`styles.ts`)
- `getBookmarksStyles(webview: vscode.Webview, extensionUri: vscode.Uri): string` — resolves `dist/webview/bookmarks/styles.css` via `webview.asWebviewUri` and returns `<link rel="stylesheet" href="..." />`.

## Styles (`styles.css`)
- View container (`.hk-bookmarks-view`, `.hk-bookmarks-view.is-hidden`, `.hk-bookmarks-view.is-split`) occupying the full remaining vertical flex area when in full mode, or the top half (`flex: 1 1 50%; max-height: 50%` with a bottom divider border) when in split mode.
- Header bar (`user-select: none` for clean double-clicking), title/count group, and clear-all button (`.hk-bookmarks-header`, `.hk-bookmarks-title-group`, `.hk-bookmarks-title`, `.hk-bookmarks-count`, `.hk-bookmarks-clear`, `.hk-bookmarks-clear.is-hidden`).
- Scrollable bookmark list and centered empty state (`.hk-bookmarks-list`, `.hk-bookmarks-empty-state`).
- Bookmark code cards, header actions, remove button, and monospace preview block (`.hk-bookmark-card`, `.hk-bookmark-card-header`, `.hk-bookmark-open-btn`, `.hk-bookmark-file`, `.hk-bookmark-lines-badge`, `.hk-bookmark-actions`, `.hk-bookmark-action-btn`, `.hk-bookmark-remove-btn`, `.hk-bookmark-code`).

## Notes
- Uses native `--vscode-*` CSS custom properties with subtle fallback overlays so the Bookmarks view adapts cleanly to light, dark, and high-contrast themes without depending on `promptInput/styles.css`.
