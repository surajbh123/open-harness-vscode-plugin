---
source: src/ui/sidePanel/bookmarksMessageHandler.ts
runtime: extension-host
layer: messaging
domain: bookmarks
tier: standard
status: active
stability: internal
summary: Routes bookmarks-related webview messages on the extension host to BookmarkStore, LineStore, context attachment, and editor navigation.
keywords: [bookmarks, webview-messaging, side-panel, trash-recovery, chat-attachment, categories]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - BookmarksMessageHandlerContext
  - handleBookmarksWebviewMessage
depends_on:
  - src/constants.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/stateStore/bookmarkStore.ts
  - src/stateStore/bookmarkTypes.ts
  - src/stateStore/lineStore.ts
  - src/ui/sidePanel/components/bookmarks/index.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 2f6fe4325a23
---

# `src/ui/sidePanel/bookmarksMessageHandler.ts`

## Purpose
Processes all bookmarks-specific webview messages on the extension host—covering category management, bookmark soft-delete/Trash recovery, note and tag edits, single and batch attachment to Chat, and file opening—so host providers stay lean.
- **Out of scope:** Webview panel lifecycle, `openSelection` message routing, and posting sync payloads (`src/ui/sidePanel/sidePanelProvider.ts`), bookmark persistence and Trash state rules (`src/stateStore/bookmarkStore.ts`), and bookmarks webview UI rendering (`src/ui/sidePanel/components/bookmarks/*`).

## Data Flow
`Bookmarks Webview UI` --(msg: `BookmarksWebviewToExtensionMessage`)--> `handleBookmarksWebviewMessage()` --> `BookmarkStore` / `LineStore` / `addLineChunksToContext` / `openFileInEditor` --> `ctx.syncBookmarks()` or `ctx.syncChatSelections()` --> `Webview UI`

## Public Contract & References
### Behaviour & Side Effects
- `handleBookmarksWebviewMessage(message, ctx)`: Returns `true` when `message.type` matches one of the 14 handled bookmark actions and `false` for unhandled messages (such as `openSelection`).
- Store mutations (`createCategory`, `setActiveCategory`, `deleteCategory`, `removeBookmark`, `clearBookmarks`, `restoreBookmark`, `restoreAllFromTrash`, `updateBookmarkNote`, `addBookmarkTag`, `removeBookmarkTag`, `moveBookmarkToCategory`) call `ctx.syncBookmarks()` only when the underlying `BookmarkStore` operation reports a change (truthy boolean or count `> 0`).
- `addBookmarkToChat` / `addBookmarksToChat`: Clones each bookmark into a fresh `SelectedLineChunk` with a new `crypto.randomUUID()`, copies `lines`, preserves optional `languageId`, includes `note` only if non-empty after `.trim()`, appends to `ctx.chatSelectionStore`, and invokes `ctx.addLineChunksToContext(chunks, ctx.shouldFocusChatOnAdd())` when provided (falling back to `ctx.syncChatSelections(ctx.shouldFocusChatOnAdd())`).
- `openFile`: Fires `void ctx.openFileInEditor(message.fileName)` asynchronously without awaiting completion.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `BookmarksMessageHandlerContext` | interface | _local / re-exported_ |
| `handleBookmarksWebviewMessage` | `(message: BookmarksWebviewToExtensionMessage, ctx: BookmarksMessageHandlerContext) -> boolean` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleWebviewMessage()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/stateStore/bookmarkStore.ts` — `BookmarkStore`
  - `src/stateStore/bookmarkTypes.ts` — `BookmarkItem`
  - `src/stateStore/lineStore.ts` — `LineStore`, `SelectedLineChunk`
  - `src/ui/sidePanel/components/bookmarks/index.ts` — `BookmarksWebviewToExtensionMessage`
- **External packages:** `crypto`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Mutates injected `BookmarkStore` and `LineStore` instances; does not access VS Code storage directly.
- **Logging:** Uses `logger` under `LOG_SCOPES.SIDE_PANEL` with lazy `() => ...` payloads to log `debug` when adding single or batch bookmarks to Chat and `error` if `ctx.openFileInEditor()` rejects.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `createCategory` | `{ name, setActive? }` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `setActiveCategory` | `{ categoryId }` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `deleteCategory` | `{ categoryId }` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `removeBookmark` | `{ bookmarkId }` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `clearBookmarks` | `{ categoryId? }` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `restoreBookmark` | `{ bookmarkId }` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `restoreAllFromTrash` | `{}` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `updateBookmarkNote` | `{ bookmarkId, note }` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `addBookmarkTag` | `{ bookmarkId, tag }` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `removeBookmarkTag` | `{ bookmarkId, tag }` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `moveBookmarkToCategory` | `{ bookmarkId, categoryId }` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `addBookmarkToChat` | `{ bookmarkId }` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `addBookmarksToChat` | `{ bookmarkIds }` | `handleBookmarksWebviewMessage()` |
| `webview -> host` | `openFile` | `{ fileName }` | `handleBookmarksWebviewMessage()` |

*(Outbound sync messages—`syncBookmarks`, `syncChatSelections`, and `syncAttachedContext`—are emitted indirectly through the injected `ctx` callbacks.)*

## Invariants & Gotchas
- **`openSelection` intentionally falls through:** Although `openSelection` is part of `BookmarksWebviewToExtensionMessage`, this handler returns `false` for it so the host provider can handle line-range navigation uniformly alongside Chat selection clicks.
- **`createCategory` activation default:** When `message.setActive` is omitted, `createCategory` defaults it to `true` (`message.setActive ?? true`).
- **Fresh chunk identity on Chat attachment:** `toChatSelectionChunk` assigns a new UUID and shallow-copies `bookmark.lines` so edits or removals in Chat selections never mutate the stored bookmark.
- **Optional unified context hook:** When `ctx.addLineChunksToContext` is provided, `syncChatSelections` is NOT called directly—the hook is responsible for syncing attached context and focusing the Chat tab.

## Change Coupling
- **Code siblings:** Adding or changing message variants requires matching updates in `src/ui/sidePanel/components/bookmarks/config.ts` (`BookmarksWebviewToExtensionMessage`), the bookmarks webview client, and host callers (`src/ui/sidePanel/sidePanelProvider.ts` and full bookmarks panel host).
- **State contract:** Relies on `BookmarkStore` mutation methods returning `boolean` or affected-count `number` to gate `ctx.syncBookmarks()`.
