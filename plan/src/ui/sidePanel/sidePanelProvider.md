# `src/ui/sidePanel/sidePanelProvider.ts`

## Purpose
Implements `vscode.WebviewViewProvider` to render and manage the Zolari UI inside the Secondary Side Bar webview, composing the `topBar`, `promptInput`, and `bookmarks` UI components and routing user submissions, bookmark actions, and top bar actions to `MessageStore`, `LineStore`, `BookmarkStore`, and the extension host.

## Exports
- `ZolariSidePanelProvider` (implements `vscode.WebviewViewProvider`)

## Class Members
- `private readonly extensionUri: vscode.Uri` — extension root URI used to configure `localResourceRoots`.
- `private readonly messageStore: MessageStore` — session-scoped store (`src/stateStore/messageStore.ts`) where submitted side panel messages are collected.
- `private readonly chatSelectionStore: LineStore` — session-scoped store (`src/stateStore/lineStore.ts`) holding editor selections attached to the chat composer.
- `private readonly bookmarkStore: BookmarkStore` — session-scoped store (`src/stateStore/bookmarkStore.ts`) holding bookmarked editor selections.
- `private promptInputConfig: PromptInputConfig` — active declarative configuration for the bottom prompt composer options (defaults to `DEFAULT_PROMPT_INPUT_CONFIG`).
- `private topBarConfig: TopBarConfig` — active declarative configuration for the top bar title and injected actions/tabs/dividers (defaults to `DEFAULT_TOP_BAR_CONFIG`).
- `private bookmarksConfig: BookmarksConfig` — active declarative configuration for the bookmarks view labels and tooltips (defaults to `DEFAULT_BOOKMARKS_CONFIG`).
- `private bookmarksViewMode: BookmarksViewMode` — active display mode of the bookmarks pane (`'hidden'`, half-height `'split'`, or `'full'`; defaults to `'hidden'`).
- `private webviewView?: vscode.WebviewView` — active webview view reference (cleared on `onDidDispose`).
- `constructor(extensionUri: vscode.Uri, messageStore: MessageStore, promptInputConfig?: PromptInputConfig, topBarConfig?: TopBarConfig, chatSelectionStore?: LineStore, bookmarkStore?: BookmarkStore, bookmarksConfig?: BookmarksConfig)` — stores `extensionUri`, `messageStore`, `chatSelectionStore`, `bookmarkStore`, and optional UI configs.
- `getMessageStore(): MessageStore` — returns the session-scoped `MessageStore` backing this side panel.
- `getChatSelectionStore(): LineStore` — returns the session-scoped `LineStore` holding pending chat selection chips.
- `getBookmarkStore(): BookmarkStore` — returns the session-scoped `BookmarkStore` holding bookmarked line chunks.
- `syncChatSelections(focusChatTab?: boolean): void` — optionally switches the active top bar tab to `TOP_BAR_ITEM_IDS.CHAT` (`'chat'`, `src/constants.ts`, default `true`) with `bookmarksMode: 'hidden'` and posts `{ type: 'syncChatSelections', selections }` to the active webview.
- `syncBookmarks(focusBookmarksTab?: boolean): void` — optionally opens `TOP_BAR_ITEM_IDS.BOOKMARKS` (`'bookmarks'`, `src/constants.ts`, default `true`) in `'split'` mode (preserving `'full'` if already full) and posts `{ type: 'syncBookmarks', bookmarks }` to the active webview.
- `getTopBarConfig(): TopBarConfig` — returns the active declarative top bar configuration.
- `isVisible(): boolean` — returns whether the Zolari side panel webview (`this.webviewView?.visible`) is currently visible.
- `updatePromptInputConfig(config: PromptInputConfig): void` — updates `promptInputConfig` and posts `{ type: 'updateConfig', config }` to the active webview so toolbar options can be added, removed, or toggled at runtime.
- `updateTopBarConfig(config: TopBarConfig): void` — updates `topBarConfig` and posts `{ type: 'updateTopBarConfig', config }` to the active webview so top bar items can be added, removed, reordered, or toggled at runtime.
- `updateBookmarksConfig(config: BookmarksConfig): void` — updates `bookmarksConfig` and posts `{ type: 'updateBookmarksConfig', config }` to the active webview so bookmarks copy/tooltips can be updated at runtime.
- `setTopBarActiveItem(actionId: string, bookmarksMode?: BookmarksViewMode): void` — updates `bookmarksViewMode` and the active tab selection in `topBarConfig`, then posts `{ type: 'setTopBarActiveItem', actionId, bookmarksMode }` to the active webview.
- `resolveWebviewView(webviewView: vscode.WebviewView, _context: vscode.WebviewViewResolveContext, _token: vscode.CancellationToken): void` — configures webview options, sets initial HTML content, wires `onDidReceiveMessage` and disposal cleanup, and logs resolution.
- `private handleWebviewMessage(message: SidePanelWebviewToExtensionMessage): void` — ignores falsy messages or non-string `type`, handles `ready`, `sendMessage`, `removeChatSelection`, `openSelection`, `optionAction`, and `topBarAction`, and delegates all bookmarks-specific messages to `handleBookmarksWebviewMessage` (`src/ui/sidePanel/bookmarksMessageHandler.ts`).
- `private openFileInEditor(fileName: string): Promise<void>` — opens the target file in VS Code (`{ preview: false }`) without altering selection, logging and showing an error toast on failure.
- `private openSelectionInEditor(fileName: string, startLine: number, endLine: number): Promise<void>` — opens the file in VS Code (`{ preview: false }`), clamps the 1-based line range to document bounds, selects through the end of `endLine`, centers it in the editor, and logs + shows an error toast on failure.
- `private syncTopBarItemState(actionId: string, active?: boolean, bookmarksMode?: BookmarksViewMode): void` — updates active tab, `bookmarksViewMode`, or boolean toggle state in `topBarConfig` after a user clicks or double-clicks a top bar item (no-op for unknown IDs, `action`/`divider` variants, or non-boolean `active` on toggles).
- `private postMessagesSync(): void` — posts the current list of stored messages from `messageStore.getMessages()` to the active webview.
- `private postChatSelectionsSync(): void` — posts pending chat selection chunks from `chatSelectionStore.getChunks()` to the active webview.
- `private postBookmarksSync(): void` — posts the full `BookmarkStoreSnapshot` (`bookmarks`, `trashedBookmarks`, `categories`, `activeCategoryId`) from `bookmarkStore.getSnapshot()` to the active webview.
- `private postToWebview(message: SidePanelExtensionToWebviewMessage): void` — typed wrapper that posts a message to `webviewView.webview` when active.
- `private getHtmlForWebview(webview: vscode.Webview): string` — builds the full-height flex HTML shell with `<title>${SIDE_PANEL.TITLE}</title>` (`src/constants.ts`), a strict CSP, VS Code theme CSS variables, and the embedded `topBar`, `promptInput`, and `bookmarks` components.
- `private createNonce(): string` — generates a cryptographically random 32-character nonce via `crypto.randomBytes(16).toString('hex')` for the Content Security Policy.

## Behavior
1. When VS Code first displays `Zolari.sidePanelView`, `resolveWebviewView` runs:
   - Saves `this.webviewView = webviewView`.
   - Sets `webviewView.webview.options = { enableScripts: true, localResourceRoots: [this.extensionUri] }`.
   - Assigns `webviewView.webview.html = this.getHtmlForWebview(webviewView.webview)`.
   - Registers `webviewView.webview.onDidReceiveMessage(...)` to route incoming messages to `handleWebviewMessage`, disposing the listener when `webviewView` is disposed.
   - Registers `webviewView.onDidDispose` to dispose the message subscription, clear `this.webviewView`, and log disposal via `logger.debug('ui:sidePanel', ...)`.
   - Logs resolution via `logger.info('ui:sidePanel', 'Zolari side panel view resolved')`.
2. Initial HTML renders a full-height flex column VS Code-themed Zolari shell using native `--vscode-*` CSS variables and loads external bundled component stylesheets and scripts via `getTopBarStyles(webview, this.extensionUri)`, `getTopBarMarkup(this.topBarConfig)`, and `getTopBarScript(webview, this.extensionUri, nonce, this.topBarConfig)` from `src/ui/sidePanel/components/topBar/index.ts`, `getBookmarksStyles(webview, this.extensionUri)`, `getBookmarksMarkup(this.bookmarksConfig)`, and `getBookmarksScript(webview, this.extensionUri, nonce, this.bookmarksConfig)` from `src/ui/sidePanel/components/bookmarks/index.ts`, and `getPromptInputStyles(webview, this.extensionUri)`, `getPromptInputMarkup(this.promptInputConfig)`, and `getPromptInputScript(webview, this.extensionUri, nonce, this.promptInputConfig)` from `src/ui/sidePanel/components/promptInput/index.ts`. Markup renders `topBar` → `bookmarks` → `promptInput` so that in `'split'` mode Bookmarks appears in the top half above the prompt window; scripts load in `topBar` → `bookmarks` → `promptInput` order so all message and tab-change listeners are attached before `promptInput/client.ts` posts `{ type: 'ready' }`.
3. Enforces a strict `<meta http-equiv="Content-Security-Policy">` header (`default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';`).
4. Message routing in `handleWebviewMessage` (ignores falsy payloads or payloads whose `type` is not a string):
   - `ready`: calls `postMessagesSync()`, `postChatSelectionsSync()`, `postBookmarksSync()`, and posts `setTopBarActiveItem` (including `bookmarksMode: this.bookmarksViewMode`) when an active `tab` item exists in `topBarConfig` so the webview immediately reflects any pending selections or tab switches triggered before resolution.
   - `sendMessage`: trims `text`, ignores empty strings, captures `this.chatSelectionStore.getChunks()` as `attachedSelections`, stores the message in `MessageStore`, clears `chatSelectionStore` and posts `syncChatSelections` when selections were attached, logs via `logger.info('ui:sidePanel', ...)`, and posts `{ type: 'messageAdded', message }` back to the webview.
   - `removeChatSelection`: removes the matching chunk from `chatSelectionStore` and posts `syncChatSelections` only when a chunk was actually removed.
   - `openSelection`: calls `openSelectionInEditor(fileName, startLine, endLine)` to open the file (`{ preview: false }`), clamp the 1-based line range to document bounds, select from column `0` of `startLine` through the end of `endLine`, and center the range in VS Code; catches errors, logs via `logger.error('ui:sidePanel', 'Failed to open selection in editor', ...)`, and shows `vscode.window.showErrorMessage(\`Unable to open ${fileName}.\`)`.
   - `optionAction`: logs via `logger.debug('ui:sidePanel', ...)` as an extension point for toolbar option actions (`+ Add`, `Agent`, `Local`, `Default`, `Efficiency`, settings, `mic`).
   - `topBarAction`: syncs active tab/toggle state and `bookmarksViewMode` into host state via `syncTopBarItemState` (ignoring unknown IDs, `action`/`divider` variants, and non-boolean `active` values on toggles) and logs via `logger.debug('ui:sidePanel', ...)` as an extension point for top bar actions (`new-chat`, `chat`, `history`, `bookmarks`, `cloud`, `more`, or any custom injected item).
   - Default (bookmarks messages): delegates `createCategory`, `setActiveCategory`, `deleteCategory`, `removeBookmark`, `clearBookmarks`, `restoreBookmark`, `restoreAllFromTrash`, `updateBookmarkNote`, `addBookmarkTag`, `removeBookmarkTag`, `moveBookmarkToCategory`, `addBookmarkToChat`, `addBookmarksToChat`, and `openFile` to `handleBookmarksWebviewMessage` (`src/ui/sidePanel/bookmarksMessageHandler.ts`).

## Notes & Edge Cases
- `resolveWebviewView` is called lazily by VS Code the first time the view becomes visible (e.g., when the user clicks the editor title bar logo button or the bottom status bar `Zolari` link).
- With `retainContextWhenHidden: true` set during registration, switching tabs inside the Secondary Side Bar keeps the webview alive instead of tearing it down on every switch.
