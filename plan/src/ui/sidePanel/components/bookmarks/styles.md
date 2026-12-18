# `src/ui/sidePanel/components/bookmarks/styles.ts`, `styles.css`, and `styles/*.css`

## Purpose
Provides VS Code theme-aware styling for the Bookmarks workspace, organized into modular CSS partials bundled by `esbuild` into `dist/webview/bookmarks/styles.css`.

## Structure
- `styles.ts` — exports `getBookmarksStyles(webview, extensionUri): string` returning a `<link rel="stylesheet">` tag for `dist/webview/bookmarks/styles.css`.
- `styles.css` — entry stylesheet importing the 4 partials:
  - `styles/layout.css` — `.hk-bookmarks-view` visibility/split/full/collapsed sizing (`.is-collapsed` hides body panes and rotates the collapse chevron), `body.hk-harness-dropdown-open` blur backdrop, `body.hk-harness-not-ready` disabled body state, `.is-split .hk-bookmarks-full-only` hiding rule, header, `.hk-bookmarks-header-icon-btn`, and shared button primitives.
  - `styles/toolbar.css` — inline New Category bar, Live Search input, Category/`Group by` select pills, Trash toggle badge, and Active Category routing banner.
  - `styles/list.css` — scrollable list, collapsible Category cards (with active green accent), collapsible File headers, compact bookmark rows, checkboxes, action buttons, and `#tag` pills / inline tag input.
  - `styles/preview.css` — bottom Code Preview Pane, 2-column line-number gutter + code grid, Word Wrap mode, lightweight syntax highlight token classes (`.hk-tok-*`), editable note input, and footer actions.
