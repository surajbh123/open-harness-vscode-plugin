# `src/ui/sidePanel/components/topBar/styles.ts` & `styles.css`

## Purpose
Provides scoped CSS for the side panel top bar (`hk-topbar`), left title, right-aligned injected action buttons, active tab highlight, and vertical dividers in `styles.css` (bundled by `esbuild` to `dist/webview/topBar/styles.css`) and loads it via a `<link>` tag from `styles.ts`.

## Exports (`styles.ts`)
- `getTopBarStyles(webview: vscode.Webview, extensionUri: vscode.Uri): string` — resolves `dist/webview/topBar/styles.css` via `webview.asWebviewUri` and returns `<link rel="stylesheet" href="..." />`.

## Styles (`styles.css`)
- Scoped CSS rules for `.hk-topbar`, `.hk-topbar-title`, `.hk-topbar-actions`, `.hk-topbar-btn` (including `:hover`, `:focus-visible`, and `.is-active`), `.hk-topbar-divider`, and `.hk-topbar-icon` using native `--vscode-*` theme variables.
