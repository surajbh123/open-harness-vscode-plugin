# `src/ui/sidePanel/index.ts`

## Purpose
Feature entry point for the HarnessKit **Secondary Side Bar** panel. Registers the HarnessKit `WebviewViewProvider` with a session-scoped `MessageStore` and exposes a helper to programmatically open and focus the side panel when triggered by the plugin launcher (`src/ui/launcher/index.ts`).

## Exports
- `SIDE_PANEL_CONTAINER_ID = 'harnesskit-side-panel'` — view container ID under `contributes.viewsContainers.secondarySidebar` in `package.json` (alphanumeric, `_`, and `-` only per VS Code's container ID schema).
- `SIDE_PANEL_VIEW_ID = 'HarnessKit.sidePanelView'` — webview view ID under `contributes.views['harnesskit-side-panel']` in `package.json`.
- `SIDE_PANEL_FOCUS_COMMAND = 'HarnessKit.sidePanelView.focus'` — VS Code's auto-generated focus command for `SIDE_PANEL_VIEW_ID`.
- `registerSidePanel(context: vscode.ExtensionContext): HarnessKitSidePanelProvider` — instantiates a session-scoped `MessageStore` and `HarnessKitSidePanelProvider`, registers the provider via `vscode.window.registerWebviewViewProvider`, attaches the disposable to `context.subscriptions`, and returns the provider instance.
- `openSidePanel(): Promise<void>` — reveals the Secondary Side Bar (if collapsed) and switches focus to the HarnessKit view tab via `vscode.commands.executeCommand(SIDE_PANEL_FOCUS_COMMAND)`.
- Re-exports `HarnessKitSidePanelProvider` from `src/ui/sidePanel/sidePanelProvider.ts`.
- Re-exports `MessageStore`, `PromptOptionValue`, and `UserMessage` from `src/stateStore/messageStore.ts`.
- Re-exports `DEFAULT_PROMPT_INPUT_CONFIG`, `PromptHeaderHint`, `PromptInputConfig`, `PromptOptionItem`, and `PromptOptionVariant` from `src/ui/sidePanel/components/promptInput/index.ts`.
- Re-exports `DEFAULT_TOP_BAR_CONFIG`, `TopBarConfig`, `TopBarItem`, and `TopBarItemVariant` from `src/ui/sidePanel/components/topBar/index.ts`.

## Responsibilities
1. Instantiate a session-scoped `new MessageStore()` (`src/stateStore/messageStore.ts`) and pass it to `new HarnessKitSidePanelProvider(context.extensionUri, messageStore)`.
2. Register the provider with `vscode.window.registerWebviewViewProvider(SIDE_PANEL_VIEW_ID, provider, { webviewOptions: { retainContextWhenHidden: true } })` so UI state is preserved when the user switches to another tab in the Secondary Side Bar (e.g., `Chat`).
3. Push the registration disposable onto `context.subscriptions`.
4. Log registration via `logger.debug('ui:sidePanel', ...)` (`src/utils/logger/logger.ts`).
5. Provide `openSidePanel()` for the launcher (`HarnessKit.openWindow`) and any future commands to open/focus the HarnessKit side panel in the Secondary Side Bar.

## Notes & Edge Cases
- Uses VS Code's native `viewsContainers.secondarySidebar` contribution point (supported in VS Code `^1.106.0`; project targets `^1.146.0`), so the HarnessKit tab docks directly in the right-hand Secondary Side Bar alongside `Chat` without requiring the user to manually drag it there.
- If the user moves the HarnessKit view to another container (primary sidebar or bottom panel), `HarnessKit.sidePanelView.focus` still opens and focuses it wherever it currently lives.
