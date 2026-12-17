# `src/ui/launcher/index.ts`

## Purpose
Feature entry point for the Zolari plugin launcher UI. Wires together the editor title bar logo button and the bottom status bar name item so clicking either triggers `Zolari.openWindow`.

## Exports
- `OPEN_WINDOW_COMMAND` — sourced from `COMMANDS.OPEN_WINDOW` (`'Zolari.openWindow'`, `src/constants.ts`, must match `package.json`), bound to both the editor title bar logo button and the status bar item.
- `registerLauncher(context: vscode.ExtensionContext): vscode.StatusBarItem` — registers the `Zolari.openWindow` command handler, creates and shows the status bar launcher item, and attaches all disposables to `context.subscriptions`.
- Re-exports `STATUS_BAR_ITEM_ID`, `STATUS_BAR_PRIORITY`, and `createLauncherStatusBarItem` from `src/ui/launcher/statusBar.ts`.

## Responsibilities
1. Register the `OPEN_WINDOW_COMMAND` (`Zolari.openWindow`) command handler via `vscode.commands.registerCommand`.
   - Logs command invocation via `logger.info(LOG_SCOPES.LAUNCHER, 'Zolari launcher triggered')` (`src/utils/logger/logger.ts`).
   - Calls `await toggleSidePanel()` (`src/ui/sidePanel/index.ts`) so clicking either the editor title bar logo icon or the bottom status bar `Zolari` link toggles the Zolari panel in VS Code's Secondary Side Bar (opening and focusing it if hidden, or closing the Secondary Side Bar if Zolari is currently visible).
   - Wraps execution in `try/catch`, logging unexpected errors via `logger.error(LOG_SCOPES.LAUNCHER, ...)` and showing `vscode.window.showErrorMessage(STATUS_BAR.TOGGLE_ERROR_MESSAGE)`.
2. Create and display the bottom status bar launcher item via `createLauncherStatusBarItem(OPEN_WINDOW_COMMAND)` (`src/ui/launcher/statusBar.ts`).
3. Push both the command disposable and the status bar item onto `context.subscriptions` for automatic cleanup on deactivation.
4. Return the created `vscode.StatusBarItem` so other modules can update its text/tooltip later if needed.
