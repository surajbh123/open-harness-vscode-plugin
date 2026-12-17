# `src/stateStore/lineStore.ts`

## Purpose
Central in-memory store in `stateStore` that holds the array of selected line chunks captured by the user, including file name and line numbers.

## Data Structure
```ts
export interface SelectedLineChunk {
  id: string;          // Unique chunk ID (crypto.randomUUID())
  fileName: string;    // File name/path from editor.document.fileName
  startLine: number;   // 1-based starting line number
  endLine: number;     // 1-based ending line number
  lines: string[];     // Selected line contents
  languageId?: string; // Optional VS Code document language ID
  note?: string;       // Optional user note carried over when sent from Bookmarks
}
```

## API — `export class LineStore`
- `private readonly storedChunks: SelectedLineChunk[]` — session-scoped array storing each captured selection chunk in insertion order.
- `addChunks(chunks: SelectedLineChunk[]): number` — appends one or more chunks and returns the updated total count.
- `removeChunk(chunkId: string): boolean` — removes a stored chunk by its `id` and returns `true` if a matching chunk was removed.
- `getChunks(): readonly SelectedLineChunk[]` — returns a shallow copy to prevent external mutation.
- `clearChunks(): void` — empties the store in place.

## Future Considerations
- Optionally persist the array across sessions using `context.workspaceState`.
