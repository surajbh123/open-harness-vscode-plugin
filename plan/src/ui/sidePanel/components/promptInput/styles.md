# `src/ui/sidePanel/components/promptInput/styles.ts` & `styles.css`

## Purpose
Provides scoped, VS Code-themed CSS for the `promptInput` message output list and bottom-pinned prompt composer card in `styles.css` (bundled by `esbuild` to `dist/webview/promptInput/styles.css`) and loads it via a `<link>` tag from `styles.ts`.

## Exports (`styles.ts`)
- `getPromptInputStyles(webview: vscode.Webview, extensionUri: vscode.Uri): string` — resolves `dist/webview/promptInput/styles.css` via `webview.asWebviewUri` and returns `<link rel="stylesheet" href="..." />`.

## Styles (`styles.css`)
- Panel view container (`.hk-panel-view`, `.hk-panel-view.is-hidden`) for toggling between Chat and Bookmarks views.
- Scrollable message output container (`.hk-messages`), empty state (`.hk-empty-state`), printed message bubbles (`.hk-message-item`), and attached message selection chips (`.hk-message-chips`, `.hk-message-chip`).
- Outer rounded composer shell (`.hk-composer-outer`), top hint bar (`.hk-hint-bar`, `.hk-status-dot`, `.hk-shortcut`), inner composer card (`.hk-composer-card`), and pending selection chips (`.hk-selection-chips`, `.hk-selection-chip`, `.hk-selection-chip-open`, `.hk-selection-chip-remove`).
- Customizable option controls (`.hk-pill`, `.hk-pill-dashed`, `.hk-dropdown-btn`, `.hk-icon-btn`), borderless auto-growing `.hk-textarea`, and circular `.hk-send-btn`.
- Bookmarks view header, count badge, clear action, scrollable list, and bookmark code cards (`.hk-bookmarks-header`, `.hk-bookmarks-list`, `.hk-bookmark-card`, `.hk-bookmark-open-btn`, `.hk-bookmark-lines-badge`, `.hk-bookmark-action-btn`, `.hk-bookmark-code`).

## Notes
- Built exclusively on native `--vscode-*` CSS custom properties so it adapts cleanly to light, dark, and high-contrast VS Code themes.
