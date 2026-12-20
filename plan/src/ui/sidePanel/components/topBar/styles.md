---
source: src/ui/sidePanel/components/topBar/styles.ts
companion_sources:
  - src/ui/sidePanel/components/topBar/styles.css
runtime: extension-host
layer: style
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Emits the stylesheet link tag for the bundled side panel top bar CSS and defines scoped VS Code theme styles.
keywords: [top-bar, styles, css, webview-uri, theme-variables]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getTopBarStyles
depends_on: []
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/topBar/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: e6568f847c4b
---

# `src/ui/sidePanel/components/topBar/styles.ts`

## Purpose
Resolves and emits the `<link rel="stylesheet">` tag for `dist/webview/topBar/styles.css` in `styles.ts`, and defines scoped theme-aware styling in companion `styles.css` (bundled by `esbuild`) using the `--zk-*` Pure Black & Indigo tokens (with VS Code fallbacks) for `.hk-topbar`, `.hk-topbar-title`, `.hk-topbar-actions`, `.hk-topbar-btn` (`:hover`, `:focus-visible`, `.is-active`), `.hk-topbar-divider`, and `.hk-topbar-icon`.
- **Out of scope:** Top bar HTML structure (`src/ui/sidePanel/components/topBar/markup.ts`), interactive state toggles (`src/ui/sidePanel/components/topBar/client.ts`), and bundle entry configuration (`esbuild.js`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getTopBarStyles` | `(webview: vscode.Webview, extensionUri: vscode.Uri) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

## Change Coupling
- **Build (`esbuild.js`):** Output path `dist/webview/topBar/styles.css` must match the `esbuild` CSS bundle target.
- **Companion assets:** Class names (`.hk-topbar*`, `.is-active`) are shared with `src/ui/sidePanel/components/topBar/markup.ts` and `src/ui/sidePanel/components/topBar/client.ts`.
