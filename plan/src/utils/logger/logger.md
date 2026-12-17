# `src/utils/logger/logger.ts`

## Purpose
Lightweight development logger for **Zolari** to trace execution flow and diagnose runtime issues while running the extension in development, with all logs automatically removed from production builds.

## Build-Time Flag
- Uses a compile-time constant `__DEV__` (injected by `esbuild.js`):
  - **Development (`npm run compile` / `watch`)**: `__DEV__ === true` — logs are active.
  - **Production (`npm run package` / `--production`)**: `__DEV__ === false` — all logger branches (Output Channel, console, and file writing) are dead-code eliminated by esbuild.

## Where Logs Are Printed (Dev Only)
1. **VS Code Output Panel**: `Ctrl + Shift + U` → select **`Zolari`** from the dropdown.
2. **Debug Console**: `Ctrl + Shift + Y` in the main VS Code window while debugging with `F5`.
3. **Log File on Disk (`context.logUri`)**: Appends formatted log lines to `<context.logUri>/zolari-dev.log`, using VS Code's built-in per-session extension log directory so the workspace stays clean and out of git. On startup, the logger prints the exact log file path to the Output Panel and Debug Console.

## API
- `initLogger(context: vscode.ExtensionContext): void`
  - In dev mode only:
    - Creates a VS Code Output Channel using `APP_NAME` (`'Zolari'`, `src/constants.ts`) and registers it in `context.subscriptions` for disposal on deactivate.
    - Ensures `context.logUri` directory exists and initializes `<context.logUri>/<DEV_LOG_FILE_NAME>` (`zolari-dev.log`, `src/constants.ts`) for appending log entries. If directory creation fails, file logging is disabled gracefully (Output Channel + console still work).
    - Logs `Development logger initialized` under `LOG_SCOPES.LOGGER` with the resolved `logFilePath`.
  - File write errors are caught internally so logging never interrupts extension commands.
- `logger.debug(scope: string, message: string, data?: unknown): void`
- `logger.info(scope: string, message: string, data?: unknown): void`
- `logger.warn(scope: string, message: string, data?: unknown): void`
- `logger.error(scope: string, message: string, error?: unknown): void`

## Log Format (Dev Only)
`[HH:MM:SS] [LEVEL] [scope] message` (+ optional serialized `data` or `error` stack trace).
