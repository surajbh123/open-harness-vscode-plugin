# `src/chunkSelector/index.ts`

## Purpose
Feature entry point for `chunkSelector`. Wires together the line store and command registration so `src/extension.ts` stays minimal.

## Planned Responsibilities
- Instantiate or expose the `lineStore` (`src/chunkSelector/lineStore.ts`).
- Export a `registerChunkSelector(context: vscode.ExtensionContext)` helper that registers `JarvisChat.storeSelectedLines` (`src/chunkSelector/storeSelectedLines.ts`) and adds its disposable to `context.subscriptions`.
