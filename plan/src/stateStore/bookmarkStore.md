---
source: src/stateStore/bookmarkStore.ts
runtime: extension-host
layer: state
domain: bookmarks
tier: full
status: active
stability: public-api
summary: Workspace-persisted store for code bookmarks, categories, active routing, tags, notes, and recoverable Trash.
keywords: [bookmarks, state-store, persistence, categories, trash, tags, workspace-storage]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - BookmarkStore
  - BookmarkCategory
  - BookmarkItem
  - BookmarkStoreSnapshot
  - TrashedBookmarkItem
depends_on:
  - src/constants.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/stateStore/bookmarkTypes.ts
  - src/stateStore/lineStore.ts
used_by_count: 7
used_by:
  - src/chunkSelector/index.ts
  - src/chunkSelector/storeSelectedLines.ts
  - src/extension.ts
  - src/harness/mcp/zolariIdeMcpServer.ts
  - src/ui/sidePanel/bookmarksMessageHandler.ts
  - src/ui/sidePanel/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 1b29f0cedcbe
---

# `src/stateStore/bookmarkStore.ts`

## Purpose
Manages Zolari code bookmarks, custom categories, active destination routing (`New bookmarks save here`), normalized `#tags`, editable notes, and soft-deleted Trash recovery, persisting workspace snapshots to `ExtensionContext.storageUri/bookmarks.json` with `workspaceState` fallback.
- **Out of scope:** Shared browser-safe bookmark interfaces (`src/stateStore/bookmarkTypes.ts`), extracting active editor selections (`src/chunkSelector/storeSelectedLines.ts`), and webview message handling (`src/ui/sidePanel/bookmarksMessageHandler.ts`).

## State Machine & Lifecycle
- **Initialization lifecycle:** `constructed (default 'general' category active)` -> `initialize()` (idempotent guard via `this.initialized`) -> `hydrated` -> `flush()` on extension deactivation.
- **Bookmark item lifecycle:** `active (storedBookmarks)` --(`removeBookmark` / `clearBookmarks`)--> `trashed (trashedBookmarks, stamped with deletedAt)` --(`restoreBookmark` / `restoreAllFromTrash`)--> `active (storedBookmarks)`.
- **Guards & fallbacks:**
  - `initialize()` merges persisted records with any categories, bookmarks, or Trash entries created in memory before `initialize()` resolved, deduplicating by `id`.
  - Built-in default category (`DEFAULT_BOOKMARK_CATEGORY.ID = 'general'`, `isDefault: true`) cannot be deleted; deleting any custom category reassigns its active bookmarks and resets `activeCategoryId` (if targeted) back to the default category.
  - Restoring a trashed bookmark whose original category was deleted routes it back to the default category.

## Public Contract & References
### Behaviour & Side Effects
- `constructor(context?)`: Seeds the built-in default category (`general` / `General`, `isDefault: true`) as `activeCategoryId`; runs purely in-memory when `context` is omitted.
- `initialize()`: Idempotently reads `storageUri/bookmarks.json` (falling back to `workspaceState`), validates and hydrates records via `hydrateCategory` / `hydrateBookmarkItem` / `hydrateTrashedBookmarkItem`, backfills missing `absolutePath`/`relativePath`, prepends hydrated bookmarks ahead of pre-init in-memory items, and logs summary counts.
- `flush()`: Awaits `persistQueue` so pending async disk/state writes finish cleanly during extension deactivation.
- `createCategory(name, setActive = true)`: Trims `name` (returns `undefined` if blank); on case-insensitive match returns the existing category (optionally activating it), otherwise creates a UUID-backed category and schedules persistence.
- `deleteCategory(categoryId)`: Refuses unknown or `isDefault` categories; splices out the category, migrates its active bookmarks to the default category, resets `activeCategoryId` if needed, and schedules persistence.
- `addBookmarks(chunks, categoryId?)`: Resolves `absolutePath` and POSIX `relativePath` via `resolveBookmarkPaths`, stamps a shared `createdAt = Date.now()`, routes to `categoryId` (if valid) or `activeCategoryId`, initializes `tags: []` and `note: chunk.note ?? ''`, schedules persistence, and logs via `logger.info`.
- `removeBookmark(bookmarkId)` / `clearBookmarks(categoryId?)`: Soft-deletes into `trashedBookmarks` (unshifted newest-first with `deletedAt: Date.now()`) and schedules persistence.
- `restoreBookmark(bookmarkId)` / `restoreAllFromTrash()`: Strips `deletedAt`, restores items back to `storedBookmarks` (falling back to the default category if the original category no longer exists), and schedules persistence.
- `addBookmarkTag(bookmarkId, rawTag)` / `removeBookmarkTag(bookmarkId, rawTag)`: Normalizes tags to a single leading `#` (`normalizeTag`), deduplicates/matches case-insensitively, and schedules persistence.
- `getBookmark`, `getBookmarksByIds`, `getBookmarks`, `getTrashedBookmarks`, `getCategories`, `getSnapshot`: Always return deep-cloned copies (`lines`, `tags`, category objects) to prevent external mutation of store internals.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `BookmarkStore` | class | `src/chunkSelector/index.ts` (`module`, `registerChunkSelector()`); `src/chunkSelector/storeSelectedLines.ts` (`appendChunksToStore()`, `createAddSelectionToBookmarksHandler()`, `module`); `src/extension.ts` (`activate()`, `module`); `src/harness/mcp/zolariIdeMcpServer.ts`; `src/ui/sidePanel/bookmarksMessageHandler.ts`; `src/ui/sidePanel/index.ts` (`module`, `registerSidePanel()`); *(+1 more files)* |
| `.constructor` | `(context?: vscode.ExtensionContext)` | *constructed via `BookmarkStore`* |
| `.initialize` | `() -> Promise<void>` | `src/extension.ts` (`activate()`) |
| `.flush` | `() -> Promise<void>` | `src/extension.ts` (`deactivate()`) |
| `.getCategories` | `() -> readonly BookmarkCategory[]` | _internal / unused_ |
| `.getActiveCategoryId` | `() -> string` | _internal / unused_ |
| `.setActiveCategory` | `(categoryId: string) -> boolean` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.createCategory` | `(name: string, setActive?) -> BookmarkCategory \| undefined` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.deleteCategory` | `(categoryId: string) -> boolean` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.addBookmarks` | `(chunks: readonly SelectedLineChunk[], categoryId?: string) -> number` | `src/chunkSelector/storeSelectedLines.ts` (`appendChunksToStore()`); `src/harness/mcp/zolariIdeMcpServer.ts` (`ZolariIdeMcpServer.executeTool()`) |
| `.removeBookmark` | `(bookmarkId: string) -> boolean` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.clearBookmarks` | `(categoryId?: string) -> number` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.restoreBookmark` | `(bookmarkId: string) -> boolean` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.restoreAllFromTrash` | `() -> number` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.updateBookmarkNote` | `(bookmarkId: string, note: string) -> boolean` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.addBookmarkTag` | `(bookmarkId: string, rawTag: string) -> boolean` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.removeBookmarkTag` | `(bookmarkId: string, rawTag: string) -> boolean` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.moveBookmarkToCategory` | `(bookmarkId: string, categoryId: string) -> boolean` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.getBookmark` | `(bookmarkId: string) -> BookmarkItem \| undefined` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.getBookmarksByIds` | `(bookmarkIds: readonly string[]) -> BookmarkItem[]` | `src/ui/sidePanel/bookmarksMessageHandler.ts` (`handleBookmarksWebviewMessage()`) |
| `.getBookmarks` | `() -> readonly BookmarkItem[]` | _internal / unused_ |
| `.getTrashedBookmarks` | `() -> readonly TrashedBookmarkItem[]` | _internal / unused_ |
| `.getSnapshot` | `() -> BookmarkStoreSnapshot` | `src/harness/mcp/zolariIdeMcpServer.ts` (`ZolariIdeMcpServer.executeTool()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.postBookmarksSync()`) |

**Re-exports:**
- From `src/stateStore/bookmarkTypes.ts` *(type-only)*: `BookmarkCategory`, `BookmarkItem`, `BookmarkStoreSnapshot`, `TrashedBookmarkItem`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `BOOKMARK_STORAGE`, `DEFAULT_BOOKMARK_CATEGORY`, `LOG_SCOPES`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/stateStore/bookmarkTypes.ts` — `BookmarkCategory`, `BookmarkItem`, `BookmarkStoreSnapshot`, `TrashedBookmarkItem`
  - `src/stateStore/lineStore.ts` — `SelectedLineChunk`
- **External packages:** `crypto`, `fs/promises`, `path`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.workspace.workspaceFolders`, `vscode.workspace.asRelativePath`, `vscode.Uri.file`, `ExtensionContext.storageUri`, `ExtensionContext.workspaceState`.
- **Subprocesses & External I/O:** Reads and writes JSON on disk at `<context.storageUri.fsPath>/bookmarks.json` using `fs/promises` (`mkdir`, `readFile`, `writeFile`, `rename`).
- **State & Storage:** Primary storage is `ExtensionContext.storageUri/bookmarks.json` (`BOOKMARK_STORAGE.FILE_NAME`, schema `BOOKMARK_STORAGE.SCHEMA_VERSION = 1`); falls back to `context.workspaceState` under `BOOKMARK_STORAGE.STATE_KEY` (`zolari.bookmarks.snapshot`) when `storageUri` is unavailable (e.g., no workspace folder open), or remains in-memory when no `context` is supplied.
- **Lifecycle & Disposables:** Callers must invoke `await bookmarkStore.initialize()` at activation and `await bookmarkStore.flush()` during `deactivate()` to prevent truncated or lost trailing writes.

## Error Handling
- **Throws:** Public methods do not throw on missing IDs, invalid inputs, or persistence I/O errors (returning `false`, `0`, or `undefined` on invalid lookups).
- **Surfaces to user:** Silent — persistence read/write failures are logged without showing modal notifications.
- **Logging:** Dev `logger` under `LOG_SCOPES.BOOKMARK_STORE` (`debug` for fresh start, active category updates, single trash/restore; `info` for hydration summary, category create/delete, batch add/clear/restore; `warn` for non-`ENOENT` disk read failures and persistence write failures).

## Performance & Async Behaviour
- **Serialized write queue (`persistQueue`):** Every mutating method calls `schedulePersist()`, chaining `persistNow()` onto a single promise queue so rapid UI edits (typing notes, toggling tags) never race or corrupt the JSON file while keeping mutations synchronous in memory.
- **Atomic file writes with fallback:** Writes pretty-printed JSON to `<filePath>.tmp` and renames to `<filePath>`; falls back to direct `fs.writeFile(filePath, ...)` if `fs.rename` fails (e.g., transient Windows file lock).

## Design Decisions (Why)
- **Soft-delete Trash instead of hard delete:** Moving removed or cleared bookmarks into `trashedBookmarks` lets users recover accidentally cleared categories without confirmation modal friction.
- **Store both `absolutePath` and `relativePath`:** Keeps editor navigation reliable via `absolutePath` while rendering concise, multi-root-aware POSIX paths in the UI; `hydrateBookmarkItem` backfills missing path fields for older persisted records.
- **External disk file over `workspaceState` when available:** Avoids bloating VS Code's `workspaceState` database with multi-line code snippets while still working in untitled/folderless windows via `workspaceState` fallback.

## Invariants & Gotchas
- **Multi-root relative paths:** `resolveBookmarkPaths` sets `includeWorkspaceFolder = folders.length > 1` so `relativePath` prefixes the workspace folder name only in multi-root workspaces and always normalizes `\` to `/`.
- **Default category invariant:** `this.categories[0]` is always the built-in default category (`isDefault: true`); `hydrateCategory` preserves its persisted `createdAt` without duplicating it.
- **Defensive cloning:** Never return raw references from `storedBookmarks`, `trashedBookmarks`, or `categories`; every getter clones arrays (`lines`, `tags`) and objects.
- **Tag normalization:** `normalizeTag` strips whitespace and any number of leading `#` characters, then prepends a single `#` (returning `''` for empty/hash-only input).
- **Platform quirks:** Windows AV/indexer file locks can cause `fs.rename(tempPath, filePath)` to fail; the `catch` fallback to direct `fs.writeFile` preserves data durability.

## Change Coupling
- **Code siblings:** Re-exports all types from `src/stateStore/bookmarkTypes.ts`; consumes `BOOKMARK_STORAGE`, `DEFAULT_BOOKMARK_CATEGORY`, and `LOG_SCOPES.BOOKMARK_STORE` from `src/constants.ts`; wired in `src/extension.ts` (`initialize()` / `flush()`), `src/chunkSelector/storeSelectedLines.ts`, and `src/ui/sidePanel/bookmarksMessageHandler.ts`.
- **Migration:** Changing `PersistedBookmarkStoreState` or `BookmarkItem` fields requires updating `hydrateCategory` / `hydrateBookmarkItem` / `hydrateTrashedBookmarkItem` and bumping `BOOKMARK_STORAGE.SCHEMA_VERSION` in `src/constants.ts` if breaking.
