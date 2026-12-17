# `src/ui/sidePanel/components/bookmarks/client/previewPane.ts`

## Purpose
Wires and renders the bottom Code Preview Pane (`#bookmarks-preview-pane`, Full Mode only).

## Exports
- `PreviewPaneCallbacks`, `PreviewPaneController`
- `createPreviewPane(state, callbacks): PreviewPaneController` — returns `{ render(state) }`:
  - Hidden in Split Mode, Trash view, or when no bookmark is selected.
  - Displays filename + line range, **Word Wrap** toggle, and **Copy** button (copies snippet via `navigator.clipboard.writeText` with check-icon feedback).
  - Renders line-numbered, syntax-highlighted code lines using `buildHighlightedCodeFragment`.
  - Provides an **Editable Note** input saved via debounced (350ms), `blur`, and `Enter` commits (`updateBookmarkNote`).
  - Footer actions: **Open in Editor** (`openSelection`) and **Send Selected to Chat** (sends all ticked checkboxes via `addBookmarksToChat` with live count, or falls back to the previewed bookmark via `addBookmarkToChat`).
