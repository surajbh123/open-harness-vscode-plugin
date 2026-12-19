---
source: src/ui/sidePanel/components/bookmarks/client/listRenderer.ts
runtime: webview
layer: webview-ui
domain: bookmarks
tier: standard
status: active
stability: internal
summary: Renders the Bookmarks list DOM across Split Mode category cards, Full Mode grouped or flat views, inline tag editing, and Trash recovery cards.
keywords: [bookmarks, list-renderer, split-mode, full-mode, tags, trash-view]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ListRendererCallbacks
  - ListRenderer
  - createListRenderer
depends_on:
  - src/constants.ts
  - src/ui/sidePanel/components/bookmarks/client/formatters.ts
  - src/ui/sidePanel/components/bookmarks/client/state.ts
  - src/ui/sidePanel/components/bookmarks/icons.ts
type_depends_on:
  - src/stateStore/bookmarkTypes.ts
  - src/ui/sidePanel/components/bookmarks/config.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/components/bookmarks/client.ts
doc_hash: a78931c807ea
---

# `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts`

## Purpose
Renders `#bookmarks-list` with distinct Split Mode and Full Mode layouts, including collapsible category cards, nested file groups, chronological flat cards, inline `#tag` pills and creation input, multi-select checkboxes, preview selection, and Trash recovery cards.
- **Out of scope:** Filtering/grouping data selectors (`state.ts`), toolbar controls (`toolbarController.ts`), Code Preview Pane rendering (`previewPane.ts`), and host-side persistence (`src/stateStore/bookmarkStore.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `createListRenderer(listEl, emptyStateEl, callbacks)`: Returns `{ render(state) }`.
- **Render branches inside `render(state)`:**
  - **Trash view (`isTrashViewActive(state)`):** Renders flat `.hk-bm-flat-card` rows with a `Restore` button (`restoreBookmark`), or shows `emptyTrashText` / `emptyFilteredText`.
  - **Full Mode ungrouped (`mode === 'full' && groupBy === 'none'`):** Sorts visible active bookmarks newest-first (`b.createdAt - a.createdAt`) and renders flat `.hk-bm-flat-card` cards with filename, checkbox, tags, and row actions.
  - **Category-grouped view (Split Mode or Full Mode `groupBy === 'file'`):** Groups via `groupBookmarksByCategory` and skips empty groups.
    - **Split Mode:** Collapsible category cards containing minimal rows (filename, line range, snippet, row-click `openSelection`, `+ Chat`, `×` remove) — no file headers, active badges, checkboxes, tags, or preview selection.
    - **Full Mode:** Collapsible category cards with `● Active` badge or `Set Active` button (`setActiveCategory`) -> collapsible file groups (keyed by `${categoryId}::${fileName}`, with `Jump to file` -> `openFile`) -> full rows (click selects `state.previewBookmarkId` + triggers `onStateChanged()`, checkbox mutates `state.selectedBookmarkIds`, `Jump to line`, `+ Chat`, `×` remove, `#tag` pills with `onFilterByTag(tag)` / `removeBookmarkTag`, and inline `+ tag` input committing `addBookmarkTag` on Enter/blur).
- **Local collapse toggles:** Clicking a category or file header toggles `state.collapsedCategories` / `state.collapsedFiles` and toggles `.is-collapsed` directly on the DOM node without re-rendering the entire list.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ListRendererCallbacks` | interface | _local / re-exported_ |
| `ListRenderer` | interface | _local / re-exported_ |
| `createListRenderer` | `(listEl: HTMLElement, emptyStateEl: HTMLElement \| null, callbacks: ListRendererCallbacks) -> ListRenderer` | `src/ui/sidePanel/components/bookmarks/client.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `BOOKMARKS_FILTER_IDS`
  - `src/ui/sidePanel/components/bookmarks/client/formatters.ts` — `formatLineRange`, `getFileBaseName`, `getSnippetSummary`
  - `src/ui/sidePanel/components/bookmarks/client/state.ts` — `BookmarksClientState`, `getFilteredActiveBookmarks`, `getFilteredTrashedBookmarks`, `groupBookmarksByCategory`, `groupBookmarksByFile`, `isTrashViewActive`
  - `src/ui/sidePanel/components/bookmarks/icons.ts` — `BOOKMARKS_ICONS`
- **Internal type-only dependencies:**
  - `src/stateStore/bookmarkTypes.ts` — `BookmarkItem`, `TrashedBookmarkItem`
  - `src/ui/sidePanel/components/bookmarks/config.ts` — `BookmarksWebviewToExtensionMessage`
<!-- AUTO:DEPS:END -->

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `openSelection` | `{ fileName, startLine, endLine }` | Split row click / Full `Jump to line` button |
| `webview -> host` | `openFile` | `{ fileName }` | Full file-group `Jump to file` button |
| `webview -> host` | `addBookmarkToChat` | `{ bookmarkId }` | Row `+ Chat` button |
| `webview -> host` | `removeBookmark` | `{ bookmarkId }` | Row `×` button |
| `webview -> host` | `setActiveCategory` | `{ categoryId }` | Category header `Set Active` button |
| `webview -> host` | `addBookmarkTag` | `{ bookmarkId, tag }` | Inline `+ tag` input commit (Enter / blur) |
| `webview -> host` | `removeBookmarkTag` | `{ bookmarkId, tag }` | Tag pill `×` button |
| `webview -> host` | `restoreBookmark` | `{ bookmarkId }` | Trash card `Restore` button |

## Security
- **Webview hardening:** All user-derived strings (`fileName`, `lines`, `tags`, `categoryName`) are assigned strictly via `textContent` / `title` / `aria-label`. `innerHTML` is used only with static trusted SVG strings from `BOOKMARKS_ICONS`.

## Invariants & Gotchas
- **Runtime boundary:** Webview renderer; never import `vscode`.
- **Static empty-state preservation:** `render()` removes only `.hk-bm-category-card, .hk-bm-flat-card` nodes rather than calling `listEl.replaceChildren()` so the static `#bookmarks-empty-state` element inside `#bookmarks-list` remains intact.
- **Single-commit inline tag guard:** The inline `+ tag` `<input>` uses a `submitted` boolean flag so pressing `Enter` (which triggers `blur` when replaced or re-rendered) never posts duplicate `addBookmarkTag` messages, and pressing `Escape` restores the `+ tag` button cleanly.
- **Event propagation isolation:** Checkboxes, tag buttons, tag inputs, and action buttons call `event.stopPropagation()` so clicking them does not trigger row click handlers (preview selection in Full Mode or `openSelection` in Split Mode).

## Change Coupling
- **Companion assets:** Emitted `.hk-bm-*` and `.is-*` classes must stay aligned with `src/ui/sidePanel/components/bookmarks/styles/list.css` and `src/ui/sidePanel/components/bookmarks/styles/layout.css`.
- **Code siblings:** Wired from `src/ui/sidePanel/components/bookmarks/client.ts`; uses icons from `src/ui/sidePanel/components/bookmarks/icons.ts` and formatters from `formatters.ts`.
