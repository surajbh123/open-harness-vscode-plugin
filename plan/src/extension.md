# `src/extension.ts`

## Purpose
Main entry point for the **HarnessKit** VS Code extension (`activate` and `deactivate` lifecycle hooks).

## Responsibilities
- Initialize the dev logger via `initLogger(context)` (`src/utils/logger/logger.ts`) and log extension activation.
- Register the `HarnessKit.helloWorld` sample command.
- Register the `chunkSelector` feature via `registerChunkSelector(context)` (`src/chunkSelector/index.ts`).
- Register the HarnessKit Secondary Side Bar view provider via `registerSidePanel(context)` (`src/ui/sidePanel/index.ts`) before registering the launcher so the view is ready when opened.
- Register the plugin launcher UI (editor title logo button + bottom status bar `HarnessKit` link) via `registerLauncher(context)` (`src/ui/launcher/index.ts`).
- Keep `deactivate` ready for any future cleanup.
