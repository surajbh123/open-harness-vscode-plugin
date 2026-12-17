# `src/stateStore/bookmarkStore.ts`

## Purpose
Session-scoped in-memory store in `stateStore` managing bookmarked editor line chunks, custom categories, active category routing (`New bookmarks save here`), `#tags`, editable notes, and soft-deleted Trash entries with recovery support.

## Re-exported Types
Re-exports `BookmarkCategory`, `BookmarkItem`, `TrashedBookmarkItem`, and `BookmarkStoreSnapshot` from `src/stateStore/bookmarkTypes.ts`.

## API — `export class BookmarkStore`
- **State:**
  - `private readonly categories: BookmarkCategory[]` — initialized with the built-in default category (`DEFAULT_BOOKMARK_CATEGORY.ID = 'general'`, `NAME = 'General'`, `isDefault: true`).
  - `private activeCategoryId: string` — destination category for new editor bookmarks (defaults to `'general'`).
  - `private readonly storedBookmarks: BookmarkItem[]` — active bookmarks in insertion order.
  - `private readonly trashedBookmarks: TrashedBookmarkItem[]` — soft-deleted bookmarks available for later recovery.
- **Category Methods:**
  - `getCategories(): readonly BookmarkCategory[]` — returns cloned categories in insertion order.
  - `getActiveCategoryId(): string` — returns the active destination category ID.
  - `setActiveCategory(categoryId: string): boolean` — switches `activeCategoryId` if `categoryId` exists.
  - `createCategory(name: string, setActive = true): BookmarkCategory | undefined` — trims name, returns existing category on case-insensitive match or creates a UUID-backed category, optionally activates it.
  - `deleteCategory(categoryId: string): boolean` — deletes a non-default category, reassigns its active bookmarks to the default category, and resets `activeCategoryId` if needed.
- **Bookmark & Trash Methods:**
  - `addBookmarks(chunks: readonly SelectedLineChunk[], categoryId?: string): number` — clones chunks into `BookmarkItem` entries routed to `categoryId` (or `activeCategoryId`), initializes `tags: []` and `note`, logs via `logger.info`, and returns total active count.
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
