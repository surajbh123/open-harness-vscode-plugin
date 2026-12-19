---
source: src/ui/sidePanel/components/bookmarks/markup.ts
runtime: extension-host
layer: markup
domain: bookmarks
tier: standard
status: active
stability: public-api
summary: Builds the static HTML shell for the side panel Bookmarks workspace including header, category/search controls, list container, and code preview pane.
keywords: [bookmarks, markup, html, split-mode, preview-pane, xss-escaping]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getBookmarksMarkup
depends_on:
  - src/constants.ts
  - src/ui/sidePanel/components/bookmarks/config.ts
  - src/ui/sidePanel/components/bookmarks/icons.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/bookmarks/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 83da1c6b8bbe
---

# `src/ui/sidePanel/components/bookmarks/markup.ts`

## Purpose
Builds the static server-rendered HTML shell for `<section id="bookmarks-view">` from `BookmarksConfig` and `BOOKMARKS_ICONS`, defining all header, category/search/filter controls, list container, and Code Preview Pane elements shared across Split and Full display modes.
- **Out of scope:** Dynamic list and preview rendering (`src/ui/sidePanel/components/bookmarks/client/`), CSS layout and Split-mode visibility rules (`src/ui/sidePanel/components/bookmarks/styles.css`, `styles/*.css`), and webview script bootstrapping (`src/ui/sidePanel/components/bookmarks/script.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `getBookmarksMarkup(config?)`: Pure HTML builder defaulting to `DEFAULT_BOOKMARKS_CONFIG`. Renders:
  - Root `<section id="bookmarks-view" class="hk-bookmarks-view is-hidden">` starting hidden.
  - Header (`#bookmarks-title`, `#bookmarks-count`, `#bookmarks-new-category-btn`, `#bookmarks-restore-all-btn`, `#clear-bookmarks-btn`, `#bookmarks-collapse-btn`, `#bookmarks-close-btn`).
  - Inline new-category creation bar (`#bookmarks-new-category-bar`, `#bookmarks-new-category-input`, `#bookmarks-new-category-submit`, `#bookmarks-new-category-cancel`; Full Mode only).
  - Controls bar (in visual order): Active Category routing banner (`#bookmarks-active-banner`, `#bookmarks-active-category-select`; Full Mode only, placed above the search bar to separate save destination from view filters), Live Search input (`#bookmarks-search-input`; Full Mode only), Category filter dropdown (`#bookmarks-category-filter` initialized with `BOOKMARKS_FILTER_IDS.ALL`, shown in both Split and Full modes), `Group by` dropdown (`#bookmarks-group-by`; Full Mode only), and Trash toggle button with badge (`#bookmarks-trash-toggle`, `#bookmarks-trash-count`; Full Mode only).
  - Scrollable list container (`#bookmarks-list` with `aria-live="polite"`) containing `#bookmarks-empty-state`.
  - Bottom Code Preview Pane (`#bookmarks-preview-pane`; Full Mode only) with metadata (`#bookmarks-preview-title`, `#bookmarks-preview-file`, `#bookmarks-preview-range`), Word Wrap & Copy icon buttons (`#bookmarks-preview-wrap-btn`, `#bookmarks-preview-copy-btn`), `#bookmarks-preview-code`, editable `#bookmarks-preview-note-input`, `#bookmarks-preview-open-btn`, and `#bookmarks-preview-send-btn` (`#bookmarks-preview-send-label`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getBookmarksMarkup` | `(config?: BookmarksConfig) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `BOOKMARKS_FILTER_IDS`
  - `src/ui/sidePanel/components/bookmarks/config.ts` — `BookmarksConfig`, `DEFAULT_BOOKMARKS_CONFIG`
  - `src/ui/sidePanel/components/bookmarks/icons.ts` — `BOOKMARKS_ICONS`
<!-- AUTO:DEPS:END -->

## Security
- **Webview hardening:** Internal `escapeHtml()` escapes `&`, `<`, `>`, `"`, and `'` for all interpolated `BookmarksConfig` labels, titles, placeholders, and tooltips. `BOOKMARKS_ICONS` SVGs and `BOOKMARKS_FILTER_IDS.ALL` are static compile-time constants.

## Invariants & Gotchas
- **Single-markup Split/Full toggle:** Full-mode-only controls carry `.hk-bookmarks-full-only` so `.hk-bookmarks-view.is-split` hides them purely via CSS without duplicating HTML.
- **Stable DOM IDs:** Every element `#id` in this shell is queried directly by the Bookmarks webview client during hydration; renaming or removing an ID breaks event wiring and state updates.

## Change Coupling
- **Code siblings:** `src/ui/sidePanel/components/bookmarks/client/*` (DOM element IDs and ARIA state attributes), `src/ui/sidePanel/components/bookmarks/config.ts` (`BookmarksConfig`), and `src/constants.ts` (`BOOKMARKS_FILTER_IDS`).
- **Companion assets:** `src/ui/sidePanel/components/bookmarks/styles/*.css` (`.hk-bookmarks-*`, `.hk-bookmarks-full-only`, `.is-hidden`).
