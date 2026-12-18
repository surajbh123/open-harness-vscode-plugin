---
source: src/ui/sidePanel/components/bookmarks/styles.ts
companion_sources:
  - src/ui/sidePanel/components/bookmarks/styles.css
  - src/ui/sidePanel/components/bookmarks/styles/layout.css
  - src/ui/sidePanel/components/bookmarks/styles/list.css
  - src/ui/sidePanel/components/bookmarks/styles/preview.css
  - src/ui/sidePanel/components/bookmarks/styles/toolbar.css
runtime: extension-host
layer: style
domain: bookmarks
tier: minimal
status: active
stability: public-api
summary: Emits the stylesheet link tag for the bundled Bookmarks CSS and organizes modular VS Code theme styles across layout, toolbar, list, and preview partials.
keywords: [bookmarks, styles, css, webview-uri, theme-variables]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getBookmarksStyles
depends_on: []
used_by:
  - src/ui/sidePanel/components/bookmarks/index.ts
doc_hash: 3e3a1653f0a8
---

# `src/ui/sidePanel/components/bookmarks/styles.ts`

## Purpose
Resolves and emits the `<link rel="stylesheet">` tag for `dist/webview/bookmarks/styles.css` in `styles.ts`, while `styles.css` bundles four modular VS Code theme-aware CSS partials via `esbuild`:
- `styles/layout.css` — `.hk-bookmarks-view` visibility/split/full/collapsed sizing (`.is-collapsed` hides body panes and rotates the collapse chevron), `body.hk-harness-dropdown-open` blur backdrop, `body.hk-harness-not-ready` disabled body state, `.is-split .hk-bookmarks-full-only` hiding rule, header, `.hk-bookmarks-header-icon-btn`, and shared button primitives.
- `styles/toolbar.css` — inline New Category bar, Live Search input, Category/`Group by` select pills, Trash toggle badge, and Active Category routing banner.
- `styles/list.css` — scrollable list, collapsible Category cards (with active green accent), collapsible File headers, compact bookmark rows, checkboxes, action buttons, and `#tag` pills / inline tag input.
- `styles/preview.css` — bottom Code Preview Pane, 2-column line-number gutter + code grid, Word Wrap mode (`.is-wrap`), lightweight syntax highlight token classes (`.hk-tok-*`), editable note input, and footer actions.
- **Out of scope:** HTML structure (`src/ui/sidePanel/components/bookmarks/markup.ts`), dynamic class toggling (`src/ui/sidePanel/components/bookmarks/client/`), and `esbuild` bundle configuration (`esbuild.js`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getBookmarksStyles` | `(webview: vscode.Webview, extensionUri: vscode.Uri) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal dependencies:** None.
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

## Change Coupling
- **Build (`esbuild.js`):** Entry `src/ui/sidePanel/components/bookmarks/styles.css` must bundle to `dist/webview/bookmarks/styles.css`.
- **Companion assets:** Mode and state classes (`.is-hidden`, `.is-split`, `.is-collapsed`, `.hk-bookmarks-full-only`, `.is-preview-selected`, `.is-wrap`, `.hk-tok-*`, `body.hk-harness-dropdown-open`, `body.hk-harness-not-ready`) are coupled with `markup.ts`, `client/*`, and the side panel harness selector.
