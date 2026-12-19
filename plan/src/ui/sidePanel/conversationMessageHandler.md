---
source: src/ui/sidePanel/conversationMessageHandler.ts
runtime: extension-host
layer: messaging
domain: side-panel-host
tier: full
status: active
stability: internal
summary: Handles multi-conversation CRUD, atomic switching, empty-draft reuse, pinning, renaming, 5-second soft-delete Undo buffering, and History/TopBar activity summaries.
keywords: [conversations, history, multi-thread, switch, pin, delete, undo, rename]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ConversationMessageHandlerDeps
  - ConversationMessageHandler
depends_on:
  - src/constants.ts
  - src/stateStore/conversationSerializer.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/harness/index.ts
  - src/stateStore/conversationRuntimeRegistry.ts
  - src/stateStore/conversationStore.ts
  - src/stateStore/storage/index.ts
  - src/ui/sidePanel/components/conversationHistory/config.ts
  - src/ui/sidePanel/components/promptInput/config.ts
  - src/ui/sidePanel/components/topBar/config.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: c066a1ebe9e4
---

# `src/ui/sidePanel/conversationMessageHandler.ts`

## Purpose
Coordinates multi-conversation lifecycle IPC between the Conversation History webview, `ConversationStore`, `ConversationRuntimeRegistry`, `HarnessSessionManager`, and `HarnessMessageHandler`.
- **Out of scope:** Per-turn harness streaming event routing (`src/ui/sidePanel/harnessMessageHandler.ts`) and webview DOM rendering (`src/ui/sidePanel/components/conversationHistory/`).

## Public Contract & References
### Behaviour & Side Effects
- `handleCreateConversation(requestedHarnessId?)`: Reuses the active thread when it is a clean empty draft (`substantiveCount === 0 && !activeTurn && context === 0 && titleSource === 'default'`), otherwise creates a new thread inheriting the last-selected harness, preserves Bookmarks Split Mode, activates it under a monotonic `switchGeneration`, and focuses `#prompt-input`.
- `handleSwitchConversation(conversationId)`: Updates active thread in `ConversationStore`, returns to Chat view, triggers atomic `HarnessMessageHandler.activateConversation()`, and syncs History + TopBar badges.
- `handleDeleteConversation(conversationId, force?)`: Prompts modal confirmation when deleting a streaming or approval-blocked thread; places idle threads in a 5-second soft-delete Undo buffer (`pendingDeletes`) before committing permanent deletion, session disposal, runtime cleanup, and draft eviction.
- `handleUndoDeleteConversation(conversationId)`: Cancels the pending soft-delete timer and restores the thread in History.
- `handleTogglePinConversation` / `handleRenameConversation` / `handleRequestRenameConversation`: Updates thread metadata (`pinned`, `title`, `titleSource: 'manual'`) and broadcasts updated summaries.
- `syncConversationList()` / `notifyConversationStatusChanged(conversationId)`: Computes `ConversationSummaryView[]`, `BackgroundConversationSummary`, and `TopBarConversationMeta` and posts them to the webview.
- `commitPendingDeletesSync()`: Synchronously cancels soft-delete timers and commits pending deletions on extension shutdown.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ConversationMessageHandlerDeps` | interface | _local / re-exported_ |
| `ConversationMessageHandler` | class (implements `vscode.Disposable`) | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider`, `ZolariSidePanelProvider.constructor()`) |
| `.constructor` | `(deps: ConversationMessageHandlerDeps)` | *constructed via `ConversationMessageHandler`* |
| `.handleWebviewMessage` | `(message: ConversationHistoryWebviewToExtensionMessage) -> boolean` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleWebviewMessage()`) |
| `.handleCreateConversation` | `(requestedHarnessId?: HarnessId) -> Promise<void>` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.createNewConversation()`) |
| `.handleSwitchConversation` | `(conversationId: string) -> Promise<void>` | _internal / unused_ |
| `.handleDeleteConversation` | `(conversationId: string, force?) -> Promise<void>` | _internal / unused_ |
| `.handleUndoDeleteConversation` | `(conversationId: string) -> Promise<void>` | _internal / unused_ |
| `.handleTogglePinConversation` | `(conversationId: string, pinned: boolean) -> Promise<void>` | _internal / unused_ |
| `.handleRequestRenameConversation` | `(conversationId?: string) -> Promise<void>` | _internal / unused_ |
| `.handleRenameConversation` | `(conversationId: string \| undefined, rawTitle: string) -> Promise<void>` | _internal / unused_ |
| `.syncConversationList` | `(includeArchived?) -> Promise<void>` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleWebviewMessage()`) |
| `.notifyConversationStatusChanged` | `(conversationId: string) -> void` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.constructor()`) |
| `.commitPendingDeletesSync` | `() -> void` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.flushPersistenceSync()`) |
| `.dispose` | `() -> void` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.dispose()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/stateStore/conversationSerializer.ts` — `isSubstantiveMessage`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/harness/index.ts` — `HarnessId`, `HarnessRegistry`, `HarnessSessionManager`
  - `src/stateStore/conversationRuntimeRegistry.ts` — `ConversationRuntimeRegistry`
  - `src/stateStore/conversationStore.ts` — `ConversationStore`
  - `src/stateStore/storage/index.ts` — `ConversationThreadMetadataV2`
  - `src/ui/sidePanel/components/conversationHistory/config.ts` — `BackgroundConversationSummary`, `ConversationHistoryExtensionToWebviewMessage`, `ConversationHistoryWebviewToExtensionMessage`, `ConversationSummaryView`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `ExtensionToWebviewMessage`
  - `src/ui/sidePanel/components/topBar/config.ts` — `TopBarConversationMeta`, `TopBarExtensionToWebviewMessage`
  - `src/ui/sidePanel/harnessMessageHandler.ts` — `HarnessMessageHandler`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->
