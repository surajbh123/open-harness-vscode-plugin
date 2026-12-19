---
source: src/ui/sidePanel/components/bookmarks/client/toolbarController.ts
runtime: webview
layer: webview-ui
domain: bookmarks
tier: standard
status: active
stability: internal
summary: Binds and renders Bookmarks header actions, inline category creation, live search, category/group-by filters, trash toggle, and active category selector.
keywords: [bookmarks, toolbar, search, category-filter, trash-toggle, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ToolbarControllerCallbacks
  - ToolbarController
  - createToolbarController
depends_on:
  - src/constants.ts
  - src/ui/sidePanel/components/bookmarks/client/state.ts
type_depends_on:
  - src/ui/sidePanel/components/bookmarks/config.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/components/bookmarks/client.ts
doc_hash: 521b5aa38586
---

# `src/ui/sidePanel/components/bookmarks/client/toolbarController.ts`

## Purpose
Wires DOM event listeners and synchronizes rendered state for the Bookmarks header controls (`+ New Category`, `Clear all`, `Restore all`), inline category creation bar, Live Search input, Category Filter dropdown, `Group by` selector, Trash toggle button with count badge, and Active Category routing banner.
- **Out of scope:** View-mode collapse/close header buttons (`src/ui/sidePanel/components/bookmarks/client.ts`), bookmark card rendering (`listRenderer.ts`), and Code Preview Pane controls (`previewPane.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `createToolbarController(state, callbacks)`: Queries toolbar DOM elements once on initialization, binds input/click/keydown/change listeners, and returns `{ render(currentState), setSearchValue(query) }`.
- **Inline category bar:** `+ New Category` toggles `.is-hidden` and clears/focuses `#bookmarks-new-category-input`; submitting (button or `Enter`) trims the name and posts `createCategory` with `setActive: true` when non-empty; Cancel or `Escape` closes the bar.
- **Header bulk actions:** `Clear all` posts `clearBookmarks` scoped to the active category filter (or `undefined` when viewing `ALL`/`TRASH`) and hides when in Trash view or when `visibleCount === 0`; `Restore all` posts `restoreAllFromTrash` and displays only in Trash view when `trashedBookmarks.length > 0`.
- **Local filter controls:** Live Search (`input`), Category Filter (`change`), `Group by` (`change`, coerced to `'none' | 'file'`), and Trash toggle (`click`, toggling between `TRASH` and `ALL`) mutate `state` and call `callbacks.onStateChanged()`.
- **Active category routing:** Changing `#bookmarks-active-category-select` posts `setActiveCategory`.
- `setSearchValue(query)`: Programmatically syncs both `state.searchQuery` and `#bookmarks-search-input.value` (used when clicking a `#tag` pill in `listRenderer.ts`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ToolbarControllerCallbacks` | interface | _local / re-exported_ |
| `ToolbarController` | interface | _local / re-exported_ |
| `createToolbarController` | `(state: BookmarksClientState, callbacks: ToolbarControllerCallbacks) -> ToolbarController` | `src/ui/sidePanel/components/bookmarks/client.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `BOOKMARKS_FILTER_IDS`
  - `src/ui/sidePanel/components/bookmarks/client/state.ts` — `BookmarksClientState`, `getFilteredActiveBookmarks`, `getFilteredTrashedBookmarks`, `isTrashViewActive`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/bookmarks/config.ts` — `BookmarksGroupBy`, `BookmarksWebviewToExtensionMessage`
<!-- AUTO:DEPS:END -->

- **DOM Element Contract:** Queries 16 IDs emitted by `src/ui/sidePanel/components/bookmarks/markup.ts` (`bookmarks-title`, `bookmarks-count`, `bookmarks-new-category-btn`, `bookmarks-restore-all-btn`, `clear-bookmarks-btn`, `bookmarks-new-category-bar`, `bookmarks-new-category-input`, `bookmarks-new-category-submit`, `bookmarks-new-category-cancel`, `bookmarks-search-input`, `bookmarks-category-filter`, `bookmarks-group-by`, `bookmarks-trash-toggle`, `bookmarks-trash-count`, `bookmarks-active-banner`, `bookmarks-active-category-select`).

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `createCategory` | `{ name, setActive: true }` | `submitNewCategory()` |
| `webview -> host` | `clearBookmarks` | `{ categoryId? }` | `#clear-bookmarks-btn` click |
| `webview -> host` | `restoreAllFromTrash` | `{}` | `#bookmarks-restore-all-btn` click |
| `webview -> host` | `setActiveCategory` | `{ categoryId }` | `#bookmarks-active-category-select` change |

## Invariants & Gotchas
- **Runtime boundary:** Webview UI controller; never import `vscode`.
- **Split Mode Trash omission:** `renderCategoryFilterOptions` omits the Trash `<option>` when `mode !== 'full'` and visually clamps the `<select>` value to `ALL` if `state.categoryFilter === TRASH` during Split Mode without mutating `state.categoryFilter`.
- **Trash view control states:** While `isTrashViewActive(currentState)` is true, `render()` hides `#bookmarks-active-banner`, disables `#bookmarks-group-by`, sets `.is-active` and `aria-pressed="true"` on `#bookmarks-trash-toggle`, and swaps `Clear all` for `Restore all`.
- **Safe option rebuilding:** Rebuilds `<select>` options via `replaceChildren()` + `document.createElement('option')` + `textContent` to prevent HTML injection from user-created category names.

## Change Coupling
- **Companion assets:** All 16 toolbar DOM IDs and `.is-hidden` / `.is-active` classes must match `src/ui/sidePanel/components/bookmarks/markup.ts` and `src/ui/sidePanel/components/bookmarks/styles/toolbar.css`.
- **Code siblings:** Wired from `src/ui/sidePanel/components/bookmarks/client.ts`; reads labels/tooltips from `BookmarksConfig` in `src/ui/sidePanel/components/bookmarks/config.ts`.
