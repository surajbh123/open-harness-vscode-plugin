---
source: src/ui/sidePanel/components/bookmarks/config.ts
runtime: shared
layer: config
domain: bookmarks
tier: standard
status: active
stability: public-api
summary: Defines Bookmarks display/grouping modes, UI copy configuration defaults, and typed extension-webview message contracts.
keywords: [bookmarks, config, messaging, view-mode, contracts]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - BookmarksViewMode
  - BookmarksGroupBy
  - BookmarksConfig
  - BookmarksWebviewToExtensionMessage
  - BookmarksExtensionToWebviewMessage
  - DEFAULT_BOOKMARKS_CONFIG
depends_on:
  - src/constants.ts
type_depends_on:
  - src/stateStore/bookmarkTypes.ts
used_by_count: 13
used_by:
  - src/ui/sidePanel/bookmarksMessageHandler.ts
  - src/ui/sidePanel/components/bookmarks/client.ts
  - src/ui/sidePanel/components/bookmarks/client/listRenderer.ts
  - src/ui/sidePanel/components/bookmarks/client/previewPane.ts
  - src/ui/sidePanel/components/bookmarks/client/state.ts
  - src/ui/sidePanel/components/bookmarks/client/toolbarController.ts
  - src/ui/sidePanel/components/bookmarks/index.ts
  - src/ui/sidePanel/components/bookmarks/markup.ts
  - src/ui/sidePanel/components/bookmarks/script.ts
  - src/ui/sidePanel/components/promptInput/client.ts
doc_hash: 63e928e8cf21
---

# `src/ui/sidePanel/components/bookmarks/config.ts`

## Purpose
Defines Bookmarks display mode (`BookmarksViewMode`) and grouping (`BookmarksGroupBy`) types, UI copy/tooltip configuration (`BookmarksConfig` and `DEFAULT_BOOKMARKS_CONFIG`), and the typed bidirectional extension-webview message contracts for the Bookmarks workspace.
- **Out of scope:** Persisted bookmark entity definitions (`src/stateStore/bookmarkTypes.ts`), UI text constants (`src/constants.ts`), extension-host message execution, and webview DOM rendering (`src/ui/sidePanel/components/bookmarks/client/`).

## Public Contract & References
### Behaviour & Side Effects
- `DEFAULT_BOOKMARKS_CONFIG`: Pure static object mapping all 32 `BookmarksConfig` labels, placeholders, empty states, and tooltips from `UI_TEXT` (`src/constants.ts`) for the header, categories, search, filters, Trash recovery, cards, and Code Preview pane.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `BookmarksViewMode` | type | `src/ui/sidePanel/components/bookmarks/client.ts`, `src/ui/sidePanel/components/bookmarks/client/state.ts`, `src/ui/sidePanel/components/promptInput/client.ts`, `src/ui/sidePanel/components/topBar/client.ts`, `src/ui/sidePanel/components/topBar/config.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `BookmarksGroupBy` | type | `src/ui/sidePanel/components/bookmarks/client/state.ts`, `src/ui/sidePanel/components/bookmarks/client/toolbarController.ts` |
| `BookmarksConfig` | interface | `src/ui/sidePanel/components/bookmarks/client.ts`, `src/ui/sidePanel/components/bookmarks/client/state.ts`, `src/ui/sidePanel/components/bookmarks/markup.ts`, `src/ui/sidePanel/components/bookmarks/script.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `BookmarksWebviewToExtensionMessage` | type | `src/ui/sidePanel/bookmarksMessageHandler.ts`, `src/ui/sidePanel/components/bookmarks/client.ts`, `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts`, `src/ui/sidePanel/components/bookmarks/client/previewPane.ts`, `src/ui/sidePanel/components/bookmarks/client/toolbarController.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `BookmarksExtensionToWebviewMessage` | type | `src/ui/sidePanel/components/bookmarks/client.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `DEFAULT_BOOKMARKS_CONFIG` | const | `src/ui/sidePanel/components/bookmarks/client.ts`, `src/ui/sidePanel/components/bookmarks/markup.ts`, `src/ui/sidePanel/components/bookmarks/script.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `UI_TEXT`
- **Internal type-only dependencies:**
  - `src/stateStore/bookmarkTypes.ts` — `BookmarkCategory`, `BookmarkItem`, `TrashedBookmarkItem`
<!-- AUTO:DEPS:END -->

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `createCategory` | `{ name: string, setActive?: boolean }` | Bookmarks client / host message handler |
| `webview -> host` | `setActiveCategory` | `{ categoryId: string }` | Bookmarks client / host message handler |
| `webview -> host` | `deleteCategory` | `{ categoryId: string }` | Bookmarks client / host message handler |
| `webview -> host` | `removeBookmark` | `{ bookmarkId: string }` | Bookmarks client / host message handler |
| `webview -> host` | `clearBookmarks` | `{ categoryId?: string }` | Bookmarks client / host message handler |
| `webview -> host` | `restoreBookmark` | `{ bookmarkId: string }` | Bookmarks client / host message handler |
| `webview -> host` | `restoreAllFromTrash` | `{}` | Bookmarks client / host message handler |
| `webview -> host` | `updateBookmarkNote` | `{ bookmarkId: string, note: string }` | Bookmarks client / host message handler |
| `webview -> host` | `addBookmarkTag` | `{ bookmarkId: string, tag: string }` | Bookmarks client / host message handler |
| `webview -> host` | `removeBookmarkTag` | `{ bookmarkId: string, tag: string }` | Bookmarks client / host message handler |
| `webview -> host` | `moveBookmarkToCategory` | `{ bookmarkId: string, categoryId: string }` | Bookmarks client / host message handler |
| `webview -> host` | `addBookmarkToChat` | `{ bookmarkId: string }` | Bookmarks client / host message handler |
| `webview -> host` | `addBookmarksToChat` | `{ bookmarkIds: string[] }` | Bookmarks client / host message handler |
| `webview -> host` | `openSelection` | `{ fileName: string, startLine: number, endLine: number }` | Bookmarks client / host message handler |
| `webview -> host` | `openFile` | `{ fileName: string }` | Bookmarks client / host message handler |
| `host -> webview` | `syncBookmarks` | `{ bookmarks, trashedBookmarks, categories, activeCategoryId }` | Host sync / Bookmarks client `message` listener |
| `host -> webview` | `updateBookmarksConfig` | `{ config: BookmarksConfig }` | Host sync / Bookmarks client `message` listener |

## Invariants & Gotchas
- **Runtime boundary:** Imported by both extension-host modules (`markup.ts`, `script.ts`, host handlers) and browser webview bundles (`bookmarks/client/*`, `topBar/client.ts`); must never import `vscode`, Node built-ins, or DOM globals.

## Change Coupling
- **Code siblings:** Updating `BookmarksWebviewToExtensionMessage` or `BookmarksExtensionToWebviewMessage` requires matching updates in the bookmarks host message handler and `src/ui/sidePanel/components/bookmarks/client/*`. Updating `BookmarksViewMode` affects `src/ui/sidePanel/components/topBar/client.ts` and `src/ui/sidePanel/components/bookmarks/styles/layout.css`.
- **Constants:** Adding fields to `BookmarksConfig` / `DEFAULT_BOOKMARKS_CONFIG` requires matching entries in `UI_TEXT` (`src/constants.ts`).
