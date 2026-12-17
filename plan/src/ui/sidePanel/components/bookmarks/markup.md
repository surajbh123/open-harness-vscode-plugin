# `src/ui/sidePanel/components/bookmarks/markup.ts`

## Purpose
Generates the HTML structure for the side panel Bookmarks view from a declarative `BookmarksConfig`.

## Exports
- `getBookmarksMarkup(config?: BookmarksConfig): string` — builds the HTML fragment (defaulting to `DEFAULT_BOOKMARKS_CONFIG`) containing:
  - `<section id="bookmarks-view" class="hk-bookmarks-view is-hidden">` (hidden until the Bookmarks top bar tab is selected):
    - `.hk-bookmarks-header` with `#bookmarks-title`, `#bookmarks-count` (starts at `0`), and `#clear-bookmarks-btn` (starts `.is-hidden`).
    - `<div id="bookmarks-list" class="hk-bookmarks-list" aria-live="polite">` with `#bookmarks-empty-state` (`.hk-bookmarks-empty-state`).

## Internal Helpers
- `escapeHtml(value: string): string` — escapes `&`, `<`, `>`, `"`, `'` for safe HTML attribute and text interpolation.
