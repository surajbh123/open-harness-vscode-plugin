# `src/ui/sidePanel/components/bookmarks/client/toolbarController.ts`

## Purpose
Wires and renders the Bookmarks header (`+ New Category`, `Clear all`, `Restore all`), inline category creation bar, Live Search input, Category Filter dropdown, `Group by` toggle, Trash toggle button with count badge, and Active Category routing banner.

## Exports
- `ToolbarControllerCallbacks`, `ToolbarController`
- `createToolbarController(state, callbacks): ToolbarController` — binds DOM events and returns `{ render(state), setSearchValue(query) }`:
  - `+ New Category` toggles the inline input bar; Enter/Create posts `createCategory`.
  - `Clear all` posts `clearBookmarks` scoped to the filtered category (or all active bookmarks).
  - `Restore all` (shown in Trash view) posts `restoreAllFromTrash`.
  - Live Search, Category Filter, `Group by`, and Trash toggle update local `BookmarksClientState` and trigger re-render.
  - Active Category selector posts `setActiveCategory`.
  - In Split Mode, Category Filter omits the Trash option so Split Mode stays strictly view-by-category.
