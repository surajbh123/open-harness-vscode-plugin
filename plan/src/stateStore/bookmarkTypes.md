---
source: src/stateStore/bookmarkTypes.ts
runtime: shared
layer: shared-types
domain: bookmarks
tier: minimal
status: active
stability: public-api
summary: Browser-safe TypeScript interfaces for bookmarks, categories, Trash items, and atomic store snapshots.
keywords: [bookmarks, shared-types, categories, trash, snapshot]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - BookmarkCategory
  - BookmarkItem
  - TrashedBookmarkItem
  - BookmarkStoreSnapshot
depends_on: []
type_depends_on:
  - src/stateStore/lineStore.ts
used_by_count: 9
used_by:
  - src/harness/mcp/zolariIdeMcpServer.ts
  - src/stateStore/bookmarkStore.ts
  - src/ui/sidePanel/bookmarksMessageHandler.ts
  - src/ui/sidePanel/components/bookmarks/client/listRenderer.ts
  - src/ui/sidePanel/components/bookmarks/client/previewPane.ts
  - src/ui/sidePanel/components/bookmarks/client/state.ts
  - src/ui/sidePanel/components/bookmarks/client/toolbarController.ts
  - src/ui/sidePanel/components/bookmarks/config.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: fee418d2ff4d
---

# `src/stateStore/bookmarkTypes.ts`

## Purpose
Defines the shared, browser-safe TypeScript interfaces (`BookmarkCategory`, `BookmarkItem`, `TrashedBookmarkItem`, `BookmarkStoreSnapshot`) synced between the extension host bookmark store and the side panel webview.
- **Out of scope:** Persistence, path resolution, and mutation logic (`src/stateStore/bookmarkStore.ts`) and base selection chunk storage (`src/stateStore/lineStore.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `BookmarkCategory` | interface | `src/stateStore/bookmarkStore.ts`, `src/ui/sidePanel/components/bookmarks/client/state.ts`, `src/ui/sidePanel/components/bookmarks/config.ts` |
| `BookmarkItem` | interface | `src/stateStore/bookmarkStore.ts`, `src/ui/sidePanel/bookmarksMessageHandler.ts`, `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts`, `src/ui/sidePanel/components/bookmarks/client/previewPane.ts`, `src/ui/sidePanel/components/bookmarks/client/state.ts`, `src/ui/sidePanel/components/bookmarks/config.ts` |
| `TrashedBookmarkItem` | interface | `src/stateStore/bookmarkStore.ts`, `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts`, `src/ui/sidePanel/components/bookmarks/client/state.ts`, `src/ui/sidePanel/components/bookmarks/config.ts` |
| `BookmarkStoreSnapshot` | interface | `src/stateStore/bookmarkStore.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/stateStore/lineStore.ts` — `SelectedLineChunk`
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- **Runtime boundary:** Never import `vscode` or Node built-ins here; webview client scripts import these types directly alongside extension-host modules.
- **Path semantics:** `BookmarkItem.absolutePath` holds the full filesystem path while `relativePath` holds a workspace-relative POSIX path (prefixed with the workspace folder name in multi-root workspaces, or falling back to a normalized path outside a workspace).

## Change Coupling
- **Code siblings:** Re-exported by `src/stateStore/bookmarkStore.ts`; changing fields requires matching updates in `src/stateStore/bookmarkStore.ts` (hydration and serialization) and webview bookmarks renderers/handlers under `src/ui/sidePanel/`.
