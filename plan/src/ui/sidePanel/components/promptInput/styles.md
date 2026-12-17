# `src/ui/sidePanel/components/promptInput/styles.ts` & `styles.css`

## Purpose
Provides scoped, VS Code-themed CSS for the `promptInput` message output list and bottom-pinned prompt composer card in `styles.css` (bundled by `esbuild` to `dist/webview/promptInput/styles.css`) and loads it via a `<link>` tag from `styles.ts`.

## Exports (`styles.ts`)
- `getPromptInputStyles(webview: vscode.Webview, extensionUri: vscode.Uri): string` — resolves `dist/webview/promptInput/styles.css` via `webview.asWebviewUri` and returns `<link rel="stylesheet" href="..." />`.

## Styles (`styles.css`)
- Panel view container (`.hk-panel-view`, `.hk-panel-view.is-hidden`) for toggling between Chat and Bookmarks views.
- Scrollable message output container (`.hk-messages`), empty state (`.hk-empty-state`), printed message bubbles (`.hk-message-item`), and attached message selection chips (`.hk-message-chips`, `.hk-message-chip`).
- Outer composer wrapper and rounded shell (`.hk-composer-wrapper`, `.hk-composer-outer`), top hint bar (`.hk-hint-bar`, `.hk-hint-left`, `.hk-hint-text`, `.hk-status-dot`, `.hk-shortcut`), inner composer card (`.hk-composer-card`), and pending selection chips (`.hk-selection-chips`, `.hk-selection-chip`, `.hk-selection-chip-open`, `.hk-selection-chip-label`, `.hk-selection-chip-remove`).
- Customizable option slots and controls (`.hk-top-options`, `.hk-footer-row`, `.hk-footer-left`, `.hk-footer-right`, `.hk-pill`, `.hk-pill-dashed`, `.hk-dropdown-btn`, `.hk-icon-btn`, `.hk-icon`, `.hk-chevron`), borderless auto-growing `.hk-textarea`, and circular `.hk-send-btn`.
- Bookmarks view header, title/count group, clear action, scrollable list, and bookmark code cards (`.hk-bookmarks-header`, `.hk-bookmarks-title-group`, `.hk-bookmarks-title`, `.hk-bookmarks-count`, `.hk-bookmarks-clear`, `.hk-bookmarks-list`, `.hk-bookmark-card`, `.hk-bookmark-card-header`, `.hk-bookmark-open-btn`, `.hk-bookmark-file`, `.hk-bookmark-lines-badge`, `.hk-bookmark-actions`, `.hk-bookmark-action-btn`, `.hk-bookmark-code`).

## Notes
- Built primarily on native `--vscode-*` CSS custom properties with fallback colors (such as subtle `rgba(...)` overlays and `#3fb998`) so it adapts to light, dark, and high-contrast VS Code themes.
