# `src/stateStore/bookmarkStore.ts`

## Purpose
Dedicated session-scoped in-memory store in `stateStore` that holds bookmarked editor line chunks captured by the user via `Zolari.addSelectionToBookmarks`, keeping bookmark state independent from pending chat selections (`LineStore`).

## Data Structure
```ts
export interface BookmarkItem extends SelectedLineChunk {
  createdAt: number; // Unix timestamp in milliseconds (Date.now()) when bookmarked
}
```

## API — `export class BookmarkStore`
- `private readonly storedBookmarks: BookmarkItem[]` — session-scoped array storing each bookmarked chunk in insertion order.
- `addBookmarks(chunks: readonly SelectedLineChunk[]): number` — returns the current count immediately when `chunks` is empty; otherwise clones each chunk's `lines`, stamps `createdAt: Date.now()`, appends the `BookmarkItem` entries to `storedBookmarks`, logs `{ addedCount, totalBookmarks, bookmarks }` via `logger.info(LOG_SCOPES.BOOKMARK_STORE, 'Stored bookmarks', ...)`, and returns the updated total bookmark count.
- `removeBookmark(bookmarkId: string): boolean` — removes a stored bookmark by its `id` and returns `true` if a matching entry was removed.
- `getBookmark(bookmarkId: string): BookmarkItem | undefined` — finds a stored bookmark by its `id` and returns a cloned copy (including copied `lines`), or `undefined` if not found.
- `getBookmarks(): readonly BookmarkItem[]` — returns a shallow copy of all stored bookmarks to prevent external mutation.
- `clearBookmarks(): void` — empties the bookmark store in place.

## Future Considerations
- Optionally persist bookmarks across sessions using `context.workspaceState` or workspace-scoped storage.
