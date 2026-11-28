# `src/chunkSelector/index.ts`

## Purpose
Feature entry point for `chunkSelector`. Wires together the line store and command registration so `src/extension.ts` stays minimal.

## Responsibilities
- Export `registerChunkSelector(context: vscode.ExtensionContext): LineStore`, which:
  - Creates a session-scoped `LineStore` instance (`src/stateStore/lineStore.ts`).
  - Registers `STORE_SELECTED_LINES_COMMAND` (`JarvisChat.storeSelectedLines`) using `createStoreSelectedLinesHandler(lineStore)` (`src/chunkSelector/storeSelectedLines.ts`).
  - Pushes the command disposable onto `context.subscriptions`.
  - Returns the `LineStore` so other modules can read captured chunks.
- Re-export `LineStore`, `SelectedLineChunk`, and `STORE_SELECTED_LINES_COMMAND` as the feature's public surface.
