# `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts`

## Purpose
Renders `#bookmarks-list` with distinct Split Mode and Full Mode experiences.

## Exports
- `ListRendererCallbacks`, `ListRenderer`
- `createListRenderer(listEl, emptyStateEl, callbacks): ListRenderer` — returns `{ render(state) }`:
  - **Split Mode (`mode === 'split'`)**: strictly view-by-category only — collapsible category cards containing minimal bookmark rows (filename, line range, snippet, click-to-open, `+ Chat`, `×` Move to Trash). No file headers, `Set Active` badges, checkboxes, tags, or preview selection.
  - **Full Mode (`mode === 'full'`)**:
    - **Trash view**: flat list of soft-deleted bookmarks with **`↺ Restore`** button.
    - **Grouped by File (`groupBy === 'file'`)**: collapsible Category cards (with `● Active` badge or `Set Active` button) → collapsible File headers (with `↗ Jump to file`) → Bookmark rows (checkbox, line range, snippet, `#tag` pills with click-to-filter & `×`, inline `+ tag` input, `↗ Jump to line`, `+ Chat`, `×` Move to Trash).
    - **Ungrouped (`groupBy === 'none'`)**: flat chronological cards (newest first) showing filename, line range, snippet, checkbox, tags, and row actions.
