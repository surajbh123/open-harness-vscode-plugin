# `src/ui/launcher/statusBar.ts`

## Purpose
Creates and configures the **Zolari** status bar launcher item displayed at the bottom-right of the VS Code window (to the left of `Ln X, Col Y`) that acts as a link to toggle the Zolari plugin window.

## Exports
- `STATUS_BAR_ITEM_ID = 'Zolari.statusBar'` — stable status bar item identifier.
- `STATUS_BAR_PRIORITY = 200` — alignment priority (higher than VS Code's built-in `Ln/Col` item at `~100.5` so `Zolari` renders immediately to its left).
- `createLauncherStatusBarItem(commandId?: string): vscode.StatusBarItem` — creates, configures, shows, and returns the status bar item.

## Behavior
1. Create the status bar item using `vscode.window.createStatusBarItem(STATUS_BAR_ITEM_ID, vscode.StatusBarAlignment.Right, STATUS_BAR_PRIORITY)`.
2. Configure display properties:
   - `name`: `'Zolari'` (shown in VS Code's status bar visibility context menu).
   - `text`: `'Zolari'` (plain name; VS Code status bar items do not render raw `.svg` files directly without a custom icon font).
   - `tooltip`: `'Toggle Zolari'`
   - `command`: set to `commandId` when provided (bound to `Zolari.openWindow` from `src/ui/launcher/index.ts`).
3. Call `statusBarItem.show()` so it is visible immediately upon extension activation.
4. Log creation via `logger.debug('ui:launcher', ...)` and return the `vscode.StatusBarItem` (caller pushes it onto `context.subscriptions`).

## Notes & Edge Cases
- Requires `"onStartupFinished"` in `package.json` `activationEvents` so the status bar launcher appears automatically when VS Code starts, rather than waiting for a command to be invoked first.
- Caller (`src/ui/launcher/index.ts`) is responsible for registering the returned item in `context.subscriptions` for proper disposal.
