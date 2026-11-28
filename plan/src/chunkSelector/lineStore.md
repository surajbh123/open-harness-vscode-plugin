# `src/chunkSelector/lineStore.ts`

## Purpose
Central in-memory store for `chunkSelector` that holds the array of selected line chunks captured by the user, including file name and line numbers.

## Data Structure
```ts
export interface SelectedLineChunk {
  fileName: string;   // File name/path from editor.document.fileName
  startLine: number;  // 1-based starting line number
  endLine: number;    // 1-based ending line number
  lines: string[];    // Selected line contents
}
```
- `storedChunks: SelectedLineChunk[]` — array storing each captured selection chunk in the order added.

## Planned API
- `addChunks(chunks: SelectedLineChunk[]): number` — appends one or more chunks to `storedChunks` and returns the updated total count.
- `getChunks(): readonly SelectedLineChunk[]` — returns a read-only view (or shallow copy) of `storedChunks`.
- `clearChunks(): void` — resets `storedChunks` to an empty array.

## Future Considerations
- Optionally persist the array across sessions using `context.workspaceState`.
