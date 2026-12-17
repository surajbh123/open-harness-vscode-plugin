# `src/stateStore/context/contextStore.ts`

## Purpose
Session-scoped unified store holding pending folders, files, line ranges, and staged image attachments (`ImageContextReference`) attached to the chat composer, with O(1) canonical key deduplication.

## Exports
- `NewContextReference` — union of `Omit<FolderContextReference | FileContextReference | LinesContextReference | ImageContextReference, 'id'>`.
- `ContextStore` — `addItem`, `addItems`, `addLineChunks`, `removeItem`, `clearItems`, `getItems`, `hasItem`, `toLineChunks`.
