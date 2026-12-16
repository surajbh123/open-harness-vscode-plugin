# `src/ui/sidePanel/sidePanelProvider.ts`

## Purpose
Implements `vscode.WebviewViewProvider` to render and manage the HarnessKit UI inside the Secondary Side Bar webview, composing the `topBar` and `promptInput` UI components and routing user submissions and top bar actions to `MessageStore` and the extension host.

## Exports
- `HarnessKitSidePanelProvider` (implements `vscode.WebviewViewProvider`)

## Class Members
- `private readonly extensionUri: vscode.Uri` — extension root URI used to configure `localResourceRoots`.
- `private readonly messageStore: MessageStore` — session-scoped store (`src/stateStore/messageStore.ts`) where submitted side panel messages are collected.
- `private promptInputConfig: PromptInputConfig` — active declarative configuration for the bottom prompt composer options (defaults to `DEFAULT_PROMPT_INPUT_CONFIG`).
- `private topBarConfig: TopBarConfig` — active declarative configuration for the top bar title and injected actions/tabs/dividers (defaults to `DEFAULT_TOP_BAR_CONFIG`).
- `private webviewView?: vscode.WebviewView` — active webview view reference (cleared on `onDidDispose`).
- `constructor(extensionUri: vscode.Uri, messageStore: MessageStore, promptInputConfig?: PromptInputConfig, topBarConfig?: TopBarConfig)` — stores `extensionUri`, `messageStore`, and optional `promptInputConfig` and `topBarConfig`.
- `getMessageStore(): MessageStore` — returns the session-scoped `MessageStore` backing this side panel.
- `getTopBarConfig(): TopBarConfig` — returns the active declarative top bar configuration.
- `isVisible(): boolean` — returns whether the HarnessKit side panel webview (`this.webviewView?.visible`) is currently visible.
- `updatePromptInputConfig(config: PromptInputConfig): void` — updates `promptInputConfig` and posts `{ type: 'updateConfig', config }` to the active webview so toolbar options can be added, removed, or toggled at runtime.
- `updateTopBarConfig(config: TopBarConfig): void` — updates `topBarConfig` and posts `{ type: 'updateTopBarConfig', config }` to the active webview so top bar items can be added, removed, reordered, or toggled at runtime.
- `setTopBarActiveItem(actionId: string): void` — updates the active tab selection in `topBarConfig` and posts `{ type: 'setTopBarActiveItem', actionId }` to the active webview.
- `resolveWebviewView(webviewView: vscode.WebviewView, _context: vscode.WebviewViewResolveContext, _token: vscode.CancellationToken): void` — configures webview options, sets initial HTML content, wires `onDidReceiveMessage` and disposal cleanup, and logs resolution.
- `private handleWebviewMessage(message: SidePanelWebviewToExtensionMessage): void` — handles incoming messages from the webview script (`ready`, `sendMessage`, `optionAction`, `topBarAction`).
- `private syncTopBarItemState(actionId: string, active?: boolean): void` — updates active tab or toggle state in `topBarConfig` after a user clicks a top bar item.
- `private postMessagesSync(): void` — posts the current list of stored messages from `messageStore.getMessages()` to the active webview.
- `private postToWebview(message: SidePanelExtensionToWebviewMessage): void` — typed wrapper that posts a message to `webviewView.webview` when active.
- `private getHtmlForWebview(webview: vscode.Webview): string` — builds the full-height flex HTML shell with a strict CSP, VS Code theme CSS variables, and the embedded `topBar` and `promptInput` components.
- `private createNonce(): string` — generates a cryptographically random 32-character nonce via `crypto.randomBytes(16).toString('hex')` for the Content Security Policy.

## Behavior
1. When VS Code first displays `HarnessKit.sidePanelView`, `resolveWebviewView` runs:
   - Saves `this.webviewView = webviewView`.
   - Sets `webviewView.webview.options = { enableScripts: true, localResourceRoots: [this.extensionUri] }`.
   - Assigns `webviewView.webview.html = this.getHtmlForWebview(webviewView.webview)`.
   - Registers `webviewView.webview.onDidReceiveMessage(...)` to route incoming messages to `handleWebviewMessage`, disposing the listener when `webviewView` is disposed.
   - Registers `webviewView.onDidDispose` to dispose the message subscription, clear `this.webviewView`, and log disposal via `logger.debug('ui:sidePanel', ...)`.
   - Logs resolution via `logger.info('ui:sidePanel', 'HarnessKit side panel view resolved')`.
2. Initial HTML renders a full-height flex column VS Code-themed HarnessKit shell using native `--vscode-*` CSS variables and loads external bundled component stylesheets and scripts via `getTopBarStyles(webview, this.extensionUri)`, `getTopBarMarkup(this.topBarConfig)`, and `getTopBarScript(webview, this.extensionUri, nonce, this.topBarConfig)` from `src/ui/sidePanel/components/topBar/index.ts`, alongside `getPromptInputStyles(webview, this.extensionUri)`, `getPromptInputMarkup(this.promptInputConfig)`, and `getPromptInputScript(webview, this.extensionUri, nonce, this.promptInputConfig)` from `src/ui/sidePanel/components/promptInput/index.ts`.
3. Enforces a strict `<meta http-equiv="Content-Security-Policy">` header (`default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';`).
4. Message routing in `handleWebviewMessage`:
   - `ready`: calls `postMessagesSync()` to send `{ type: 'syncMessages', messages: this.messageStore.getMessages() }` to the webview.
   - `sendMessage`: trims `text`, ignores empty strings, calls `this.messageStore.addMessage(trimmedText, message.selectedOptions)`, logs `{ id, text, totalMessages, selectedOptions }` via `logger.info('ui:sidePanel', ...)`, and posts `{ type: 'messageAdded', message }` back to the webview.
   - `optionAction`: logs via `logger.debug('ui:sidePanel', ...)` as an extension point for toolbar option actions (`+ Add`, `Agent`, `Local`, `Default`, `Efficiency`, settings, `mic`).
   - `topBarAction`: syncs active tab/toggle state into `this.topBarConfig` and logs via `logger.debug('ui:sidePanel', ...)` as an extension point for top bar actions (`new-chat`, `chat`, `history`, `bookmarks`, `cloud`, `more`, or any custom injected item).

## Notes & Edge Cases
- `resolveWebviewView` is called lazily by VS Code the first time the view becomes visible (e.g., when the user clicks the editor title bar `HK` button or the bottom status bar `HarnessKit` link).
- With `retainContextWhenHidden: true` set during registration, switching tabs inside the Secondary Side Bar keeps the webview alive instead of tearing it down on every switch.
