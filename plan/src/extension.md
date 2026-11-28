# `src/extension.ts`

## Purpose
Main entry point for the **HarnessKit** VS Code extension (`activate` and `deactivate` lifecycle hooks).

## Responsibilities
- Initialize the dev logger via `initLogger(context)` (`src/utils/logger/logger.ts`) and log extension activation.
- Register the `chunkSelector` feature via `registerChunkSelector(context)` (`src/chunkSelector/index.ts`).
- Keep `deactivate` ready for any future cleanup.
