---
source: src/ui/sidePanel/sidePanelProvider.ts
runtime: extension-host
layer: webview-host
domain: side-panel
tier: full
status: active
stability: public-api
summary: Implements `vscode.WebviewViewProvider` for the Zolari Secondary Side Bar, composing top bar, bookmarks, and prompt composer with nonce CSP and host-to-webview message routing.
keywords: [side-panel, webview-provider, csp, nonce, message-routing, stores, secondary-sidebar]
manifest_refs:
  - contributes.views: Zolari.sidePanelView
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - SidePanelHarnessServices
  - ZolariSidePanelProvider
depends_on:
  - src/constants.ts
  - src/stateStore/bookmarkStore.ts
  - src/stateStore/context/index.ts
  - src/stateStore/conversationRuntimeRegistry.ts
  - src/stateStore/conversationSearchIndex.ts
  - src/stateStore/lineStore.ts
  - src/stateStore/messageStore.ts
  - src/ui/sidePanel/bookmarksMessageHandler.ts
  - src/ui/sidePanel/components/bookmarks/index.ts
  - src/ui/sidePanel/components/conversationHistory/index.ts
  - src/ui/sidePanel/components/harnessOutput/index.ts
  - src/ui/sidePanel/components/mermaid/index.ts
  - src/ui/sidePanel/components/promptInput/index.ts
  - src/ui/sidePanel/components/promptInput/localSlashCommands.ts
  - src/ui/sidePanel/components/topBar/index.ts
  - src/ui/sidePanel/context/index.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/conversationSearchService.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
  - src/utils/logger/logger.ts
  - src/utils/security/secretRedactor.ts
type_depends_on:
  - src/harness/index.ts
  - src/stateStore/conversationStore.ts
  - src/stateStore/storage/index.ts
used_by_count: 2
used_by:
  - src/extension.ts
  - src/ui/sidePanel/index.ts
doc_hash: 7e9c1a60df82
---

# `src/ui/sidePanel/sidePanelProvider.ts`

## Purpose
Implements `vscode.WebviewViewProvider` to render and manage the Zolari UI inside VS Code's Secondary Side Bar webview. Composes the `topBar`, `bookmarks`, `conversationHistory`, `harnessOutput`, `mermaid`, and `promptInput` components under a strict nonce-based Content Security Policy, coordinates `ConversationRuntimeRegistry` (per-thread `MessageStore`, `ContextStore`, `LineStore`), `WorkspaceIndex`, and `BookmarkStore`, and routes inbound webview messages to core handlers, `ConversationMessageHandler`, `HarnessMessageHandler`, `handleContextWebviewMessage`, and `handleBookmarksWebviewMessage`.
- **Out of scope:** Provider registration and open/close commands (`src/ui/sidePanel/index.ts`), agent harness session/streaming translation (`src/ui/sidePanel/harnessMessageHandler.ts`), context search/navigation (`src/ui/sidePanel/context/*`), bookmark mutations (`src/ui/sidePanel/bookmarksMessageHandler.ts`), and webview DOM rendering (`src/ui/sidePanel/components/*`).

## Data Flow
`Webview (topBar / bookmarks / promptInput)` --(`postMessage`)--> `ZolariSidePanelProvider.handleWebviewMessage()` --> `[Core Store Handlers | HarnessMessageHandler | handleContextWebviewMessage | handleBookmarksWebviewMessage]` --> `ZolariSidePanelProvider.postToWebview()` --> `Webview`

## State Machine & Lifecycle
- **States:** `constructed` (stores + `WorkspaceIndex` + optional `HarnessMessageHandler` active, `webviewView === undefined`) -> `resolved` (`resolveWebviewView` attaches HTML shell & `onDidReceiveMessage`) -> `view_disposed` (`webviewView.onDidDispose` unsubscribes message listener and clears `webviewView`, while stores remain alive for re-resolve) -> `provider_disposed` (`dispose()` tears down `HarnessMessageHandler` and `WorkspaceIndex`).
- **Transitions & Guards:**
  - `postToWebview()` safely no-ops when `this.webviewView` is `undefined`.
  - `bookmarksViewMode` transitions between `'hidden'`, `'split'`, and `'full'`; `syncBookmarks(true)` preserves `'full'` if already full, otherwise enters `'split'`.
  - `sendMessage` accepts non-empty text or attachment-only prompts, snapshots and clears attached context/selections atomically, hydrates ephemeral `webviewUri` previews for staged images on both `syncAttachedContext` and `messageAdded`, and forwards to `harnessMessageHandler.handlePromptSubmission()`.

## Public Contract & References
### Behaviour & Side Effects
- `ZolariSidePanelProvider.constructor(...)`: Initializes fallback session stores and `WorkspaceIndex`, and when `harnessServices` is supplied constructs `ConversationRuntimeRegistry`, `HarnessMessageHandler`, and `ConversationMessageHandler` wired together for multi-thread isolation, and subscribes to `workspaceStorageService.onDidChangeState` to push `syncWorkspaceStorageState`.
- `ZolariSidePanelProvider.createNewConversation()` / `ensureChatVisible(preserveBookmarksSplit?)`: Creates a new conversation (or reuses an empty draft) and ensures the Chat pane is visible while optionally preserving Bookmarks Split Mode.
- `ZolariSidePanelProvider.getMessageStore()` / `getContextStore()` / `getChatSelectionStore()`: Dynamically resolve the active conversation's isolated stores from `ConversationRuntimeRegistry` (falling back to session defaults when harness services are omitted).
- `ZolariSidePanelProvider.flushPersistenceSync()`: Synchronously commits pending soft-delete timers in `ConversationMessageHandler` and cancels/flushes checkpoint timers in `HarnessMessageHandler`.
- `ZolariSidePanelProvider.resolveWebviewView(webviewView)`: Sets `enableScripts: true` and least-privilege `localResourceRoots: [this.extensionUri, ...(attachmentsRoot ? [attachmentsRoot] : [])]` (never `storageUri`), assigns the nonce-CSP HTML shell embedding `topBar`, `bookmarks`, `conversationHistory`, `harnessOutput`, `mermaid`, and `promptInput` (with scripts strictly ordered `topBar` -> `bookmarks` -> `mermaid` -> `conversationHistory` -> `promptInput`), subscribes `onDidReceiveMessage`, and registers `onDidDispose` cleanup. On `ready`, triggers `harnessMessageHandler.syncToWebview()` followed by `postWorkspaceStorageState()` and `conversationMessageHandler.syncConversationList()`. Handles `requestWorkspaceTrust` by opening `workbench.trust.manage`. On `sendMessage`, awaits `ensureConversationHydrated(conversationId)` before mutating `MessageStore`.
- `ZolariSidePanelProvider.addLineChunksToContext(chunks, focusChatTab = true)` / `addResourceUrisToContext(uris, focusChatTab = true)` / `addDroppedFileBytesToContext(fileName, bytes, focusChatTab = true)` / `syncChatSelections(focusChatTab = true)`: Bridges editor/bookmark `SelectedLineChunk` items, Explorer/Editor Tab/DropZone `vscode.Uri`s (files, folders, images), or raw OS dropped file bytes into `ContextStore`, optionally switches top bar to Chat (`bookmarksMode: 'hidden'`), and posts both `syncAttachedContext` (with hydrated image `webviewUri`s) and `syncChatSelections`.
- `ZolariSidePanelProvider.syncBookmarks(focusBookmarksTab = true)`: Opens Bookmarks (`'split'` unless already `'full'`) and posts `syncBookmarks` with active bookmarks, trash, categories, and `activeCategoryId`.
- `ZolariSidePanelProvider.updatePromptInputConfig` / `updateTopBarConfig` / `updateBookmarksConfig` / `setTopBarActiveItem`: Mutate host declarative config state and immediately sync the change to the active webview.
- `ZolariSidePanelProvider.notifyHarnessDiscoveryReady()`: Forwards startup CLI discovery completion to `harnessMessageHandler?.notifyDiscoveryReady()`.
- `ZolariSidePanelProvider.dispose()`: Disposes `harnessMessageHandler` subscriptions and `workspaceIndex` file watchers.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `SidePanelHarnessServices` | interface | `src/ui/sidePanel/index.ts` |
| `ZolariSidePanelProvider` | class (implements `vscode.WebviewViewProvider`) | `src/extension.ts` (`module`, `showSearchConversationsQuickPick()`); `src/ui/sidePanel/index.ts` (`module`, `registerSidePanel()`) |
| `.constructor` | `(9 params)` | *constructed via `ZolariSidePanelProvider`* |
| `.flushPersistenceSync` | `() -> void` | `src/extension.ts` (`deactivate()`) |
| `.dispose` | `() -> void` | _internal / unused_ |
| `.notifyHarnessDiscoveryReady` | `() -> void` | `src/extension.ts` (`activate()`) |
| `.createNewConversation` | `() -> Promise<void>` | `src/extension.ts` (`activate()`) |
| `.ensureChatVisible` | `(preserveBookmarksSplit?) -> void` | _internal / unused_ |
| `.getMessageStore` | `() -> MessageStore` | _internal / unused_ |
| `.getChatSelectionStore` | `() -> LineStore` | `src/extension.ts` (`activate()`) |
| `.getContextStore` | `() -> ContextStore` | _internal / unused_ |
| `.getBookmarkStore` | `() -> BookmarkStore` | `src/extension.ts` (`activate()`) |
| `.addLineChunksToContext` | `(chunks: readonly SelectedLineChunk[], focusChatTab?) -> void` | `src/extension.ts` (`activate()`) |
| `.syncChatSelections` | `(focusChatTab?) -> void` | _internal / unused_ |
| `.syncBookmarks` | `(focusBookmarksTab?) -> void` | `src/extension.ts` (`activate()`) |
| `.addResourceUrisToContext` | `(uris: readonly vscode.Uri[], focusChatTab?) -> Promise<void>` | `src/extension.ts` (`activate()`) |
| `.addDroppedFileBytesToContext` | `(fileName: string, bytes: Uint8Array, focusChatTab?) -> Promise<void>` | `src/extension.ts` (`activate()`) |
| `.getTopBarConfig` | `() -> TopBarConfig` | _internal / unused_ |
| `.isVisible` | `() -> boolean` | `src/ui/sidePanel/index.ts` (`toggleSidePanel()`) |
| `.updatePromptInputConfig` | `(config: PromptInputConfig) -> void` | _internal / unused_ |
| `.updateTopBarConfig` | `(config: TopBarConfig) -> void` | _internal / unused_ |
| `.updateBookmarksConfig` | `(config: BookmarksConfig) -> void` | _internal / unused_ |
| `.setTopBarActiveItem` | `(actionId: string, bookmarksMode?: BookmarksViewMode) -> void` | _internal / unused_ |
| `.isHistoryViewVisible` | `() -> boolean` | `src/extension.ts` (`showSearchConversationsQuickPick()`) |
| `.switchConversation` | `(conversationId: string) -> Promise<void>` | `src/extension.ts` (`showSearchConversationsQuickPick()`) |
| `.renameConversationInteractive` | `(conversationId?: string) -> Promise<void>` | `src/extension.ts` (`activate()`, `showSearchConversationsQuickPick()`) |
| `.focusHistorySearch` | `(initialQuery?: string) -> void` | `src/extension.ts` (`showSearchConversationsQuickPick()`) |
| `.getConversationSearchService` | `() -> ConversationSearchService \| undefined` | `src/extension.ts` (`showSearchConversationsQuickPick()`) |
| `.getPendingDeleteConversationIds` | `() -> ReadonlySet<string>` | `src/extension.ts` (`runSearch()`) |
| `.getActiveConversationId` | `() -> string \| undefined` | `src/extension.ts` (`runSearch()`) |
| `.getLastSelectedHarnessId` | `() -> string \| undefined` | `src/extension.ts` (`runSearch()`) |
| `.resolveWebviewView` | `(webviewView, _context, _token) -> void` | *implements `vscode.WebviewViewProvider`* |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`, `SIDE_PANEL`, `TOP_BAR_ITEM_IDS`
  - `src/stateStore/bookmarkStore.ts` — `BookmarkStore`
  - `src/stateStore/context/index.ts` — `ContextReference`, `ContextStore`
  - `src/stateStore/conversationRuntimeRegistry.ts` — `ConversationRuntimeRegistry`
  - `src/stateStore/conversationSearchIndex.ts` — `ConversationSearchIndex`
  - `src/stateStore/lineStore.ts` — `LineStore`, `SelectedLineChunk`
  - `src/stateStore/messageStore.ts` — `MessageStore`
  - `src/ui/sidePanel/bookmarksMessageHandler.ts` — `handleBookmarksWebviewMessage`
  - `src/ui/sidePanel/components/bookmarks/index.ts` — `BookmarksConfig`, `BookmarksExtensionToWebviewMessage`, `BookmarksViewMode`, `BookmarksWebviewToExtensionMessage`, `DEFAULT_BOOKMARKS_CONFIG`, `getBookmarksMarkup`, `getBookmarksScript`, `getBookmarksStyles`
  - `src/ui/sidePanel/components/conversationHistory/index.ts` — `ConversationHistoryConfig`, `ConversationHistoryExtensionToWebviewMessage`, `ConversationHistoryWebviewToExtensionMessage`, `DEFAULT_CONVERSATION_HISTORY_CONFIG`, `getConversationHistoryMarkup`, `getConversationHistoryScript`, `getConversationHistoryStyles`
  - `src/ui/sidePanel/components/harnessOutput/index.ts` — `getHarnessOutputStyles`
  - `src/ui/sidePanel/components/mermaid/index.ts` — `getMermaidScript`, `getMermaidStyles`
  - `src/ui/sidePanel/components/promptInput/index.ts` — `DEFAULT_PROMPT_INPUT_CONFIG`, `ExtensionToWebviewMessage`, `getPromptInputMarkup`, `getPromptInputScript`, `getPromptInputStyles`, `PromptInputConfig`, `WebviewToExtensionMessage`
  - `src/ui/sidePanel/components/promptInput/localSlashCommands.ts` — `parseLocalSlashCommand`, `stripEscapedDoubleSlash`
  - `src/ui/sidePanel/components/topBar/index.ts` — `DEFAULT_TOP_BAR_CONFIG`, `getTopBarMarkup`, `getTopBarScript`, `getTopBarStyles`, `TopBarConfig`, `TopBarExtensionToWebviewMessage`, `TopBarWebviewToExtensionMessage`
  - `src/ui/sidePanel/context/index.ts` — `attachPastedTextAsFile`, `attachResourceUrisToContext`, `handleContextWebviewMessage`, `openFileInEditor`, `openSelectionInEditor`, `stageAndAttachImageBuffer`, `toWorkspaceRelativePath`, `WorkspaceIndex`
  - `src/ui/sidePanel/conversationMessageHandler.ts` — `ConversationMessageHandler`
  - `src/ui/sidePanel/conversationSearchService.ts` — `ConversationSearchService`
  - `src/ui/sidePanel/harnessMessageHandler.ts` — `HarnessMessageHandler`
  - `src/utils/logger/logger.ts` — `logger`
  - `src/utils/security/secretRedactor.ts` — `redactPayload`
- **Internal type-only dependencies:**
  - `src/harness/index.ts` — `HarnessId`, `HarnessRegistry`, `HarnessSessionManager`
  - `src/stateStore/conversationStore.ts` — `ConversationStore`
  - `src/stateStore/storage/index.ts` — `WorkspaceStorageService`
- **External packages:** `crypto`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.WebviewViewProvider`, `vscode.WebviewView`, `vscode.Uri`; hosts view `Zolari.sidePanelView`.
- **State & Storage:** Coordinates in-memory/persisted stores (`MessageStore`, `ContextStore`, `LineStore`, `BookmarkStore`), `WorkspaceIndex` FS cache, declarative UI configs (`PromptInputConfig`, `TopBarConfig`, `BookmarksConfig`), and optional `storageUri` for image attachment staging.
- **Lifecycle & Disposables:** `resolveWebviewView()` disposes `messageSubscription` on `webviewView.onDidDispose`; `dispose()` disposes `harnessMessageHandler` and `workspaceIndex`.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `ready` | `{}` | `handleWebviewMessage()` -> hydrates messages/harness, context, selections, bookmarks, active tab |
| `webview -> host` | `sendMessage` | `{ text, selectedOptions?, inlineMentions? }` | `handleWebviewMessage()` -> `MessageStore.addMessage()` + `harnessMessageHandler.handlePromptSubmission()` |
| `webview -> host` | `removeChatSelection` | `{ chunkId }` | `handleWebviewMessage()` -> removes from `LineStore` & `ContextStore` |
| `webview -> host` | `openSelection` | `{ fileName, startLine, endLine }` | `handleWebviewMessage()` -> `openSelectionInEditor()` |
| `webview -> host` | `optionAction` | `{ optionId, value }` | `handleWebviewMessage()` -> debug log |
| `webview -> host` | `topBarAction` | `{ actionId, active?, bookmarksMode? }` | `handleWebviewMessage()` -> `syncTopBarItemState()` |
| `webview -> host` | *(delegated)* | Harness, Context, and Bookmarks messages | `default` branch -> `harnessMessageHandler` -> `handleContextWebviewMessage` -> `handleBookmarksWebviewMessage` |
| `host -> webview` | `updateConfig` | `{ config: PromptInputConfig }` | `updatePromptInputConfig()` |
| `host -> webview` | `updateTopBarConfig` | `{ config: TopBarConfig }` | `updateTopBarConfig()` |
| `host -> webview` | `updateBookmarksConfig` | `{ config: BookmarksConfig }` | `updateBookmarksConfig()` |
| `host -> webview` | `setTopBarActiveItem` | `{ actionId, bookmarksMode }` | `setTopBarActiveItem()`, `ready` handler |
| `host -> webview` | `syncMessages` | `{ messages }` | `postMessagesSync()` (standalone mode without harness) |
| `host -> webview` | `syncAttachedContext` | `{ items }` | `postAttachedContextSync()` |
| `host -> webview` | `syncChatSelections` | `{ selections }` | `postChatSelectionsSync()` |
| `host -> webview` | `syncBookmarks` | `{ bookmarks, trashedBookmarks, categories, activeCategoryId }` | `postBookmarksSync()` |
| `host -> webview` | `messageAdded` | `{ message }` | `handleWebviewMessage('sendMessage')` |

## Error Handling
- **Throws:** Never throws out of `handleWebviewMessage()`; malformed messages missing string `type` are dropped immediately.
- **Surfaces to user:** Delegates error UI presentation to `HarnessMessageHandler`, `handleContextWebviewMessage`, and `handleBookmarksWebviewMessage`.
- **Logging:** Uses `logger` under `LOG_SCOPES.SIDE_PANEL` with lazy `() => ...` payload callbacks wrapped in `redactPayload()` (so secrets are scrubbed and summarizers are skipped when logging is inactive): logs `info` on view resolve and stored `sendMessage` submissions (including base64-free attached context summaries), and `debug` on disposal, toolbar/option actions, all inbound `Webview -> Host (<type>)` messages (with `attachImageData.base64Data` collapsed to `base64Length`), and all outbound `Host -> Webview (<type>)` messages.

## Security
- **Webview hardening:**
  - Enforces strict Content Security Policy: `default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';`.
  - Generates a fresh 128-bit cryptographic hex nonce (`crypto.randomBytes(16).toString('hex')`) on every `getHtmlForWebview()` call.
  - Restricts `localResourceRoots` strictly to `[this.extensionUri, ...(attachmentsRoot ? [attachmentsRoot] : [])]` (never `storageUri`, transcripts, or logs).
- **Untrusted input:** Validates message envelope (`message && typeof message.type === 'string'`) and trims `sendMessage.text` before persistence.

## Design Decisions (Why)
- **`img-src ${webview.cspSource} data:` in CSP:** Allows inline base64 data URLs for clipboard-pasted and drag-dropped image thumbnails in the prompt composer while keeping `default-src 'none'` and nonce-gated scripts.
- **Chain-of-responsibility fallback in `handleWebviewMessage`:** Keeps `ZolariSidePanelProvider` focused on shell composition and core chat state while isolating harness, context, and bookmark protocols into dedicated handler modules.
- **Dual sync (`syncAttachedContext` + `syncChatSelections`):** Preserves backward compatibility with legacy `LineStore` selection chips while migrating attachments to unified `ContextStore`.

## Invariants & Gotchas
- **Handshake ordering:** The extension host waits for the webview's `ready` message before pushing initial messages, harness state, context items, bookmarks, and active tab state so early `postMessage` calls are never lost during script bootstrap.
- **Script injection order in HTML shell:** `getTopBarScript` -> `getBookmarksScript` -> `getPromptInputScript` are emitted in order with the same per-render `nonce` so shared webview DOM hooks initialize consistently.
- **Disposal vs. re-resolve:** `webviewView.onDidDispose` only clears `this.webviewView` and the message subscription; `WorkspaceIndex` and `HarnessMessageHandler` stay alive until `ZolariSidePanelProvider.dispose()` is called on extension deactivation.
- **Bookmark add focus rule:** Adding a bookmark to chat focuses the Chat tab automatically only when `this.bookmarksViewMode === 'full'` (`shouldFocusChatOnAdd`), preserving split-view workflows.

## Change Coupling
- **Manifest (`package.json`):** View ID `Zolari.sidePanelView` and Secondary Side Bar container `zolari-side-panel`.
- **Code siblings:** Message union types in `src/ui/sidePanel/components/promptInput/config.ts`, `src/ui/sidePanel/components/topBar/config.ts`, and `src/ui/sidePanel/components/bookmarks/config.ts`; delegated handlers in `src/ui/sidePanel/harnessMessageHandler.ts`, `src/ui/sidePanel/context/contextMessageHandler.ts`, and `src/ui/sidePanel/bookmarksMessageHandler.ts`.
