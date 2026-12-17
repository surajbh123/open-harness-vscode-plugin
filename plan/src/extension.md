# `src/extension.ts`

## Purpose
Main entry point for the **Zolari** VS Code extension (`activate` and `deactivate` lifecycle hooks).

## Responsibilities
- Initialize the dev logger via `initLogger(context)` (`src/utils/logger/logger.ts`) and log extension activation.
- Register the `Zolari.helloWorld` sample command.
- Register the Zolari Secondary Side Bar view provider via `registerSidePanel(context)` (`src/ui/sidePanel/index.ts`) before registering the chunk selector and launcher so the view and its stores are ready when opened.
- Register the `chunkSelector` feature via `registerChunkSelector(context, ...)` (`src/chunkSelector/index.ts`), sharing `sidePanelProvider.getChatSelectionStore()` and `sidePanelProvider.getBookmarkStore()` and wiring `onAddToChat` / `onAddToBookmarks` to open the side panel (`openSidePanel()`) and sync the corresponding tab (`syncChatSelections(true)` / `syncBookmarks(true)`).
- Register the plugin launcher UI (editor title logo button + bottom status bar `Zolari` link) via `registerLauncher(context)` (`src/ui/launcher/index.ts`).
- Keep `deactivate` ready for any future cleanup.
