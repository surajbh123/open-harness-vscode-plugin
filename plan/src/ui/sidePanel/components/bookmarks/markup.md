# `src/ui/sidePanel/components/bookmarks/markup.ts`

## Purpose
Builds the static HTML shell for `<section id="bookmarks-view">` using `BookmarksConfig` and `BOOKMARKS_ICONS`.

## Exports
- `getBookmarksMarkup(config?: BookmarksConfig): string` — renders:
  - Header (`#bookmarks-title`, `#bookmarks-count`, `#bookmarks-new-category-btn`, `#bookmarks-restore-all-btn`, `#clear-bookmarks-btn`, `#bookmarks-collapse-btn`, `#bookmarks-close-btn`).
  - Inline new-category creation bar (`#bookmarks-new-category-bar`, Full Mode only).
  - Controls bar (in visual order): Active Category routing banner (`#bookmarks-active-banner`, Full Mode only, placed above the search bar to clearly separate save destination from view filters), Live Search input (`#bookmarks-search-input`, Full Mode only), Category filter dropdown (`#bookmarks-category-filter`, shown in both Split and Full modes), `Group by` dropdown (`#bookmarks-group-by`, Full Mode only), and Trash toggle button with badge (`#bookmarks-trash-toggle`, Full Mode only).
  - Scrollable list container (`#bookmarks-list`) with `#bookmarks-empty-state`.
  - Bottom Code Preview Pane (`#bookmarks-preview-pane`, Full Mode only) with header, Word Wrap & Copy buttons, `#bookmarks-preview-code`, editable `#bookmarks-preview-note-input`, `Open in Editor`, and `Send Selected to Chat`.
- Full-only controls carry `.hk-bookmarks-full-only` so `.hk-bookmarks-view.is-split` hides them cleanly without duplicating markup.
