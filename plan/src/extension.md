# `src/extension.ts`

## Purpose
Main entry point for the **Zolari** VS Code extension (`activate` and `deactivate` lifecycle hooks).

## Responsibilities
- Initialize the dev logger via `initLogger(context)` (`src/utils/logger/logger.ts`) and log extension activation using `LOG_SCOPES.EXTENSION` (`src/constants.ts`).
- Register the `COMMANDS.HELLO_WORLD` (`Zolari.helloWorld`) sample command showing `UI_TEXT.HELLO_WORLD_MESSAGE` (`src/constants.ts`).
- Register the Zolari Secondary Side Bar view provider via `registerSidePanel(context)` (`src/ui/sidePanel/index.ts`) before registering the chunk selector and launcher so the view and its stores are ready when opened.
- Register the `chunkSelector` feature via `registerChunkSelector(context, ...)` (`src/chunkSelector/index.ts`), sharing `sidePanelProvider.getChatSelectionStore()` and `sidePanelProvider.getBookmarkStore()` and wiring `onAddToChat` / `onAddToBookmarks` to open the side panel (`openSidePanel()`) and sync the corresponding tab (`addLineChunksToContext(chunks, true)` / `syncBookmarks(true)`).
- Register the plugin launcher UI (editor title logo button + bottom status bar `Zolari` link) via `registerLauncher(context)` (`src/ui/launcher/index.ts`).
- Keep `deactivate` ready for any future cleanup.
