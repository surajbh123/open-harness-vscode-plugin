# `src/stateStore/context/contextStore.ts`

## Purpose
Session-scoped in-memory store managing pending attached context references (folders, files, and line ranges) for the Zolari Chat composer, with canonical key deduplication.

## Exports
- `NewContextReference`: union of `Omit<FolderContextReference, 'id'>`, `Omit<FileContextReference, 'id'>`, and `Omit<LinesContextReference, 'id'>`.
- `export class ContextStore`:
  - `addItem(input: NewContextReference, preferredId?: string): ContextReference` — deduplicates by `getContextDedupeKey(input)`, returning a defensive clone of the existing item if present, or creating and storing a new item with `preferredId || crypto.randomUUID()`. Logs via `logger.debug(LOG_SCOPES.CONTEXT_STORE, ...)`.
  - `addItems(inputs: readonly NewContextReference[]): ContextReference[]` — attaches multiple items with deduplication.
  - `addLineChunks(chunks: readonly SelectedLineChunk[], toRelativePath?: (absolutePath: string) => string): LinesContextReference[]` — adapts legacy `SelectedLineChunk` entries into `lines` context references with `snippetPreview`.
  - `removeItem(itemId: string): boolean` — removes an item by ID and clears its dedupe key.
  - `getItem(itemId: string): ContextReference | undefined` — returns a defensive clone if found.
  - `getItems(): readonly ContextReference[]` — returns defensive clones in insertion order.
  - `hasKey(key: string): boolean` — O(1) lookup against the deduplication index.
  - `clearItems(): number` — clears all pending items and returns the removed count.
  - `toLineChunks(): SelectedLineChunk[]` — converts attached `lines` items back into legacy `SelectedLineChunk` format.
