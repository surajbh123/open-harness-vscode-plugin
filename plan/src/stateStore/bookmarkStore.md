# `src/stateStore/bookmarkStore.ts`

## Purpose
Workspace-persisted store in `stateStore` managing bookmarked editor line chunks, custom categories, active category routing (`New bookmarks save here`), `#tags`, editable notes, and soft-deleted Trash entries with recovery support. Persists snapshots to `ExtensionContext.storageUri/bookmarks.json` (with atomic temp-file rename and `workspaceState` fallback under `BOOKMARK_STORAGE.STATE_KEY` when no workspace storage URI is available, or purely in-memory when constructed without a context).

## Re-exported Types
Re-exports `BookmarkCategory`, `BookmarkItem`, `TrashedBookmarkItem`, and `BookmarkStoreSnapshot` from `src/stateStore/bookmarkTypes.ts`.

## API — `export class BookmarkStore`
- **Constructor:**
  - `constructor(context?: vscode.ExtensionContext)` — initializes the built-in default category (`DEFAULT_BOOKMARK_CATEGORY.ID = 'general'`, `NAME = 'General'`, `isDefault: true`) as active and binds optional persistence context.
- **State:**
  - `private readonly context?: vscode.ExtensionContext` — optional extension context enabling disk and `workspaceState` persistence across IDE reloads.
  - `private readonly categories: BookmarkCategory[]` — initialized with the built-in default category (`DEFAULT_BOOKMARK_CATEGORY.ID = 'general'`, `NAME = 'General'`, `isDefault: true`).
  - `private activeCategoryId: string` — destination category for new editor bookmarks (defaults to `'general'`).
  - `private readonly storedBookmarks: BookmarkItem[]` — active bookmarks in insertion order.
  - `private readonly trashedBookmarks: TrashedBookmarkItem[]` — soft-deleted bookmarks available for later recovery.
  - `private initialized: boolean` — guards idempotent `initialize()` loading.
  - `private persistQueue: Promise<void>` — serializes async persistence writes so rapid mutations never race or corrupt storage.
- **Persistence Lifecycle Methods:**
  - `initialize(): Promise<void>` — idempotently loads persisted categories, `activeCategoryId`, active bookmarks, and Trash from `storageUri/bookmarks.json` (falling back to `workspaceState`), validates records, backfills missing `absolutePath`/`relativePath`, and merges with any items added before initialization completed.
  - `flush(): Promise<void>` — awaits any queued persistence writes (invoked during extension deactivation).
- **Category Methods (auto-persist on mutation):**
  - `getCategories(): readonly BookmarkCategory[]` — returns cloned categories in insertion order.
  - `getActiveCategoryId(): string` — returns the active destination category ID.
  - `setActiveCategory(categoryId: string): boolean` — switches `activeCategoryId` if `categoryId` exists.
  - `createCategory(name: string, setActive = true): BookmarkCategory | undefined` — trims name, returns existing category on case-insensitive match or creates a UUID-backed category, optionally activates it.
  - `deleteCategory(categoryId: string): boolean` — deletes a non-default category, reassigns its active bookmarks to the default category, and resets `activeCategoryId` if needed.
- **Bookmark & Trash Methods (auto-persist on mutation):**
  - `addBookmarks(chunks: readonly SelectedLineChunk[], categoryId?: string): number` — clones chunks into `BookmarkItem` entries routed to `categoryId` (or `activeCategoryId`), resolves and stores both `absolutePath` (full filesystem path via `path.resolve`) and `relativePath` (workspace-relative POSIX path via `vscode.workspace.asRelativePath`, prefixing folder name in multi-root workspaces and falling back to a normalized path when outside a workspace), initializes `tags: []` and `note`, logs via `logger.info`, and returns total active count.
  - `removeBookmark(bookmarkId: string): boolean` — soft-deletes a bookmark by moving it into `trashedBookmarks` stamped with `deletedAt: Date.now()`.
  - `clearBookmarks(categoryId?: string): number` — soft-deletes all active bookmarks (or only those in `categoryId`) into `trashedBookmarks` and returns the moved count.
  - `restoreBookmark(bookmarkId: string): boolean` — restores a single bookmark from Trash back to active bookmarks (falling back to the default category if its original category was deleted).
  - `restoreAllFromTrash(): number` — restores all trashed bookmarks back into active bookmarks.
  - `updateBookmarkNote(bookmarkId: string, note: string): boolean` — updates an active bookmark's editable note.
  - `addBookmarkTag(bookmarkId: string, rawTag: string): boolean` — normalizes leading `#` and adds a deduplicated tag.
  - `removeBookmarkTag(bookmarkId: string, rawTag: string): boolean` — removes a tag (case-insensitive).
  - `moveBookmarkToCategory(bookmarkId: string, categoryId: string): boolean` — moves an active bookmark to another existing category.
  - `getBookmark(bookmarkId: string): BookmarkItem | undefined` — returns a deep-cloned bookmark or `undefined`.
  - `getBookmarksByIds(bookmarkIds: readonly string[]): BookmarkItem[]` — returns deep-cloned matching active bookmarks in requested order (used for batch Send Selected to Chat).
  - `getBookmarks(): readonly BookmarkItem[]` — returns deep-cloned copies of all active bookmarks.
  - `getTrashedBookmarks(): readonly TrashedBookmarkItem[]` — returns deep-cloned copies of all trashed bookmarks.
  - `getSnapshot(): BookmarkStoreSnapshot` — returns an atomic cloned snapshot of active bookmarks, Trash, categories, and `activeCategoryId`.
