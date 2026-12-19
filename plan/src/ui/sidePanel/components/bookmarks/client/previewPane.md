---
source: src/ui/sidePanel/components/bookmarks/client/previewPane.ts
runtime: webview
layer: webview-ui
domain: bookmarks
tier: standard
status: active
stability: internal
summary: Controls the Full Mode Code Preview Pane with syntax-highlighted lines, word-wrap, clipboard copy, debounced note editing, and batch send-to-chat.
keywords: [bookmarks, preview-pane, code-preview, notes, clipboard, batch-send]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - PreviewPaneCallbacks
  - PreviewPaneController
  - createPreviewPane
depends_on:
  - src/ui/sidePanel/components/bookmarks/client/formatters.ts
  - src/ui/sidePanel/components/bookmarks/client/state.ts
  - src/ui/sidePanel/components/bookmarks/icons.ts
type_depends_on:
  - src/stateStore/bookmarkTypes.ts
  - src/ui/sidePanel/components/bookmarks/config.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/components/bookmarks/client.ts
doc_hash: e779c09999ba
---

# `src/ui/sidePanel/components/bookmarks/client/previewPane.ts`

## Purpose
Wires DOM listeners and renders the Full Mode bottom Code Preview Pane (`#bookmarks-preview-pane`), providing line-numbered syntax-highlighted code, Word Wrap toggling, clipboard copy feedback, debounced editable notes, `Open in Editor`, and single or multi-selected `Send Selected to Chat`.
- **Out of scope:** Preview selection state reconciliation (`state.ts`), syntax tokenization (`formatters.ts`), list checkbox management (`listRenderer.ts`), and host-side note persistence (`src/stateStore/bookmarkStore.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `createPreviewPane(state, callbacks)`: Queries preview pane DOM elements once, binds action and input listeners, and returns `{ render(currentState) }`.
- **Visibility gating:** `render()` adds `.is-hidden` and clears `activePreviewBookmark` when `mode !== 'full'`, `isTrashViewActive(currentState)` is true, `previewBookmarkId` is null, or the ID no longer exists in `state.bookmarks`.
- **Word Wrap & Copy:** `#bookmarks-preview-wrap-btn` toggles `state.wordWrap`, `.is-active`, `aria-pressed`, and `.is-wrap` on `#bookmarks-preview-code`. `#bookmarks-preview-copy-btn` writes `activePreviewBookmark.lines.join('\n')` via `navigator.clipboard?.writeText` and temporarily swaps its icon to `BOOKMARKS_ICONS.check` for 1200ms.
- **Debounced note persistence:** `#bookmarks-preview-note-input` debounces `commitNoteEdit()` by 350ms on `input`, flushes immediately on `blur`, `Enter` (which also blurs the input), and before `Send Selected to Chat`, posting `updateBookmarkNote` only when the value differs from `activePreviewBookmark.note`.
- **Footer actions:** `#bookmarks-preview-open-btn` posts `openSelection`. `#bookmarks-preview-send-btn` flushes any pending note edit and posts `addBookmarksToChat` with all ticked `state.selectedBookmarkIds` (updating `#bookmarks-preview-send-label` with `(N)`), or falls back to `addBookmarkToChat` for `activePreviewBookmark.id`.
- **Code block rendering:** Rebuilds `#bookmarks-preview-code` with `.hk-bm-code-line` rows pairing 1-based line numbers (`bookmark.startLine + index`) with `buildHighlightedCodeFragment(line)`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `PreviewPaneCallbacks` | interface | _local / re-exported_ |
| `PreviewPaneController` | interface | _local / re-exported_ |
| `createPreviewPane` | `(state: BookmarksClientState, callbacks: PreviewPaneCallbacks) -> PreviewPaneController` | `src/ui/sidePanel/components/bookmarks/client.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/bookmarks/client/formatters.ts` — `buildHighlightedCodeFragment`, `formatLineRange`, `getFileBaseName`
  - `src/ui/sidePanel/components/bookmarks/client/state.ts` — `BookmarksClientState`, `isTrashViewActive`
  - `src/ui/sidePanel/components/bookmarks/icons.ts` — `BOOKMARKS_ICONS`
- **Internal type-only dependencies:**
  - `src/stateStore/bookmarkTypes.ts` — `BookmarkItem`
  - `src/ui/sidePanel/components/bookmarks/config.ts` — `BookmarksWebviewToExtensionMessage`
<!-- AUTO:DEPS:END -->

- **DOM Element Contract:** Queries 11 IDs emitted by `src/ui/sidePanel/components/bookmarks/markup.ts` (`bookmarks-preview-pane`, `bookmarks-preview-title`, `bookmarks-preview-file`, `bookmarks-preview-range`, `bookmarks-preview-wrap-btn`, `bookmarks-preview-copy-btn`, `bookmarks-preview-code`, `bookmarks-preview-note-input`, `bookmarks-preview-open-btn`, `bookmarks-preview-send-btn`, `bookmarks-preview-send-label`).
- **Browser APIs:** Uses `navigator.clipboard?.writeText`, `setTimeout`/`clearTimeout`, and `document.activeElement`.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `updateBookmarkNote` | `{ bookmarkId, note }` | `commitNoteEdit()` (350ms debounce / blur / Enter / before send) |
| `webview -> host` | `openSelection` | `{ fileName, startLine, endLine }` | `#bookmarks-preview-open-btn` click |
| `webview -> host` | `addBookmarksToChat` | `{ bookmarkIds }` | `#bookmarks-preview-send-btn` click (when checkboxes selected) |
| `webview -> host` | `addBookmarkToChat` | `{ bookmarkId }` | `#bookmarks-preview-send-btn` click (fallback to previewed item) |

## Performance & Async Behaviour
- Note edits are debounced at 350ms to avoid flooding `postMessage` and workspace state writes on every keystroke, while still flushing deterministically on `blur`, `Enter`, or `Send Selected to Chat`.
- Rapid Copy button clicks clear the prior 1200ms `copyResetTimer` before scheduling a new icon reset.

## Invariants & Gotchas
- **Runtime boundary:** Webview controller; never import `vscode`.
- **Focused note input preservation:** During `render()`, `#bookmarks-preview-note-input.value` is overwritten only when switching to a different bookmark (`!isSameBookmark`) or when the input is not focused (`document.activeElement !== noteInput`), preventing host syncs from clobbering mid-edit typing.
- **Flush note before sending to chat:** `#bookmarks-preview-send-btn` calls `commitNoteEdit()` prior to posting `addBookmarksToChat` / `addBookmarkToChat` so any unsaved note edit is flushed before the bookmark is attached.

## Change Coupling
- **Companion assets:** All 11 preview DOM IDs and `.hk-bm-code-line` / `.hk-bm-code-gutter` / `.hk-bm-code-text` / `.is-wrap` / `.is-hidden` classes must match `src/ui/sidePanel/components/bookmarks/markup.ts` and `src/ui/sidePanel/components/bookmarks/styles/preview.css`.
- **Code siblings:** Wired from `src/ui/sidePanel/components/bookmarks/client.ts`; syntax spans come from `formatters.ts` and copy/check icons from `src/ui/sidePanel/components/bookmarks/icons.ts`.
