# `src/ui/sidePanel/index.ts`

## Purpose
Feature entry point for the Zolari **Secondary Side Bar** panel. Registers the Zolari `WebviewViewProvider` with a session-scoped `MessageStore` and optional `LineStore` / `BookmarkStore` instances, and exposes helpers to programmatically open, close, and toggle the side panel from the plugin launcher (`src/ui/launcher/index.ts`), chunk selector callbacks (`src/extension.ts`), or other commands.

## Exports
- `SIDE_PANEL_CONTAINER_ID` — sourced from `SIDE_PANEL.CONTAINER_ID` (`'zolari-side-panel'`, `src/constants.ts`, matching `contributes.viewsContainers.secondarySidebar` in `package.json`).
- `SIDE_PANEL_VIEW_ID` — sourced from `SIDE_PANEL.VIEW_ID` (`'Zolari.sidePanelView'`, `src/constants.ts`, matching `contributes.views['zolari-side-panel']` in `package.json`).
- `SIDE_PANEL_FOCUS_COMMAND` — sourced from `SIDE_PANEL.FOCUS_COMMAND` (`'Zolari.sidePanelView.focus'`, VS Code's auto-generated focus command for `SIDE_PANEL_VIEW_ID`).
- `SIDE_PANEL_CLOSE_COMMAND` — sourced from `SIDE_PANEL.CLOSE_COMMAND` (`'workbench.action.closeAuxiliaryBar'`, VS Code's built-in command to close the Secondary Side Bar).
- `SidePanelOptions` — optional `{ chatSelectionStore?: LineStore; bookmarkStore?: BookmarkStore }` passed to `registerSidePanel`.
- `registerSidePanel(context: vscode.ExtensionContext, options?: SidePanelOptions): ZolariSidePanelProvider` — instantiates a session-scoped `MessageStore` and `ZolariSidePanelProvider` (passing optional `chatSelectionStore` and `bookmarkStore`), tracks the active provider instance for visibility checks, registers the provider via `vscode.window.registerWebviewViewProvider`, attaches cleanup disposables to `context.subscriptions`, and returns the provider instance.
- `openSidePanel(): Promise<void>` — reveals the Secondary Side Bar (if collapsed) and switches focus to the Zolari view tab via `vscode.commands.executeCommand(SIDE_PANEL_FOCUS_COMMAND)`.
- `closeSidePanel(): Promise<void>` — closes VS Code's Secondary Side Bar via `vscode.commands.executeCommand(SIDE_PANEL_CLOSE_COMMAND)`.
- `toggleSidePanel(): Promise<void>` — closes the Secondary Side Bar via `closeSidePanel()` if the registered `ZolariSidePanelProvider` is currently visible (`isVisible() === true`); otherwise opens and focuses the Zolari view via `openSidePanel()`.
- Re-exports `ZolariSidePanelProvider` from `src/ui/sidePanel/sidePanelProvider.ts`.
- Re-exports `BookmarkItem` and `BookmarkStore` from `src/stateStore/bookmarkStore.ts`.
- Re-exports `LineStore` and `SelectedLineChunk` from `src/stateStore/lineStore.ts`.
- Re-exports `MessageStore`, `PromptOptionValue`, and `UserMessage` from `src/stateStore/messageStore.ts`.
- Re-exports `BookmarksConfig` and `DEFAULT_BOOKMARKS_CONFIG` from `src/ui/sidePanel/components/bookmarks/index.ts`.
- Re-exports `DEFAULT_PROMPT_INPUT_CONFIG`, `PromptHeaderHint`, `PromptInputConfig`, `PromptOptionItem`, and `PromptOptionVariant` from `src/ui/sidePanel/components/promptInput/index.ts`.
- Re-exports `DEFAULT_TOP_BAR_CONFIG`, `TopBarConfig`, `TopBarItem`, and `TopBarItemVariant` from `src/ui/sidePanel/components/topBar/index.ts`.

## Responsibilities
1. Instantiate a session-scoped `new MessageStore()` (`src/stateStore/messageStore.ts`) and pass it to `new ZolariSidePanelProvider(context.extensionUri, messageStore, undefined, undefined, options.chatSelectionStore, options.bookmarkStore)`.
2. Register the provider with `vscode.window.registerWebviewViewProvider(SIDE_PANEL_VIEW_ID, provider, { webviewOptions: { retainContextWhenHidden: true } })` so UI state is preserved when the user switches to another tab in the Secondary Side Bar (e.g., `Chat`).
3. Track the registered `provider` in a module-scoped `activeSidePanelProvider` reference (cleared on disposal) and push both the provider registration and cleanup disposable onto `context.subscriptions`.
4. Log registration via `logger.debug(LOG_SCOPES.SIDE_PANEL, ...)` (`src/utils/logger/logger.ts`).
5. Provide `openSidePanel()`, `closeSidePanel()`, and `toggleSidePanel()` for the launcher (`Zolari.openWindow`, via `toggleSidePanel()`), chunk selector callbacks (`src/extension.ts`, via `openSidePanel()`), and other commands to open, close, or toggle the Zolari side panel in the Secondary Side Bar.

## Notes & Edge Cases
- Uses VS Code's native `viewsContainers.secondarySidebar` contribution point (supported in VS Code `^1.106.0`; project targets `^1.146.0`), so the Zolari tab docks directly in the right-hand Secondary Side Bar alongside built-in tabs such as `Chat`.
- If the Secondary Side Bar is open on another tab (e.g., `Chat`), `isVisible()` returns `false`, so `toggleSidePanel()` switches to and focuses Zolari instead of closing the Secondary Side Bar; a subsequent click closes it.
- If the user moves the Zolari view to another container (primary sidebar or bottom panel), `Zolari.sidePanelView.focus` still opens and focuses it wherever it currently lives, while `closeSidePanel()` targets the Secondary Side Bar (`workbench.action.closeAuxiliaryBar`).
