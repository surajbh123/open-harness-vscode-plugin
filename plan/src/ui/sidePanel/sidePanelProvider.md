# `src/ui/sidePanel/sidePanelProvider.ts`

## Purpose
Implements `vscode.WebviewViewProvider` to render and manage the Zolari UI inside the Secondary Side Bar webview, composing `topBar`, `bookmarks`, and `promptInput` components and wiring `MessageStore`, `ContextStore`, `WorkspaceIndex`, `LineStore`, `BookmarkStore`, and optional `HarnessMessageHandler`.

## Exports
- `SidePanelHarnessServices` — `{ conversationStore, harnessRegistry, harnessSessionManager, storageUri? }`
- `ZolariSidePanelProvider` (implements `vscode.WebviewViewProvider`, plus `dispose(): void`)

## Key Members & Methods
- Stores & engine: `messageStore: MessageStore`, `chatSelectionStore: LineStore`, `contextStore: ContextStore`, `workspaceIndex: WorkspaceIndex`, `bookmarkStore: BookmarkStore`, `harnessMessageHandler?: HarnessMessageHandler`.
- `dispose(): void` — disposes `harnessMessageHandler` subscriptions and `workspaceIndex` file-system watchers.
- `notifyHarnessDiscoveryReady(): void` — forwards startup CLI discovery completion to `harnessMessageHandler` so the webview receives refreshed harnesses and persisted messages.
- `getMessageStore()`, `getChatSelectionStore()`, `getContextStore()`, `getBookmarkStore()`, `getTopBarConfig()`, `isVisible()`.
- `addLineChunksToContext(chunks: readonly SelectedLineChunk[], focusChatTab = true): void` — adds editor/bookmark line chunks into `ContextStore` (with workspace-relative paths and `snippetPreview`), optionally switches to Chat, and syncs both `syncAttachedContext` and `syncChatSelections`.
- `syncChatSelections(focusChatTab = true): void` — bridges any pending legacy `chatSelectionStore` chunks into `ContextStore`, optionally focuses Chat, and posts `syncAttachedContext` + `syncChatSelections`.
- `syncBookmarks(focusBookmarksTab = true): void` — opens Bookmarks (`split` or preserving `full`) and posts `syncBookmarks`.
- `updatePromptInputConfig`, `updateTopBarConfig`, `updateBookmarksConfig`, `setTopBarActiveItem`.
- `resolveWebviewView(...)` — configures webview options, strict nonce-CSP HTML shell (allowing `img-src ${webview.cspSource} data:` for image context thumbnails), message listener, and disposal cleanup.

## Message Routing (`handleWebviewMessage`)
- `ready`: when `harnessMessageHandler` is present, calls `harnessMessageHandler.syncToWebview()` (which re-hydrates persisted messages, any active streaming turn, and `syncHarnessState`), otherwise posts `syncMessages`; also posts `syncAttachedContext`, `syncChatSelections`, `syncBookmarks`, and active top bar tab state.
- `sendMessage`: snapshots `contextStore.getItems()` (`attachedContext`), `contextStore.toLineChunks()` (`attachedSelections`), and `message.inlineMentions`, persists via `messageStore.addMessage(...)`, clears both `contextStore` and `chatSelectionStore`, syncs empty context to the webview, posts `messageAdded`, and delegates live agent execution to `harnessMessageHandler.handlePromptSubmission(storedMessage)`.
- `removeChatSelection`: removes matching ID from both `chatSelectionStore` and `contextStore` and syncs.
- `openSelection`: delegates to `openSelectionInEditor` (`src/ui/sidePanel/context/contextNavigator.ts`).
- `optionAction` / `topBarAction`: logs / syncs top bar state.
- Default: delegates harness messages (`selectHarness`, `setHarnessOption`, `cancelActiveTurn`, `triggerHarnessLogin`) to `harnessMessageHandler.handleWebviewMessage(...)`, then context messages to `handleContextWebviewMessage(...)`, then bookmarks messages to `handleBookmarksWebviewMessage(...)`.
