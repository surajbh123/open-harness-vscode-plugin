---
source: src/stateStore/conversationRuntimeRegistry.ts
runtime: extension-host
layer: state
domain: state
tier: standard
status: active
stability: public-api
summary: Per-conversation runtime registry isolating MessageStore, ContextStore, LineStore, harness turn state, approvals, diffs, and delta sequences with LRU eviction.
keywords: [conversations, runtime, isolation, background-streaming, lru, approvals, delta-seq]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ConversationActivityStatus
  - QueuedSwitchTarget
  - ConversationRuntime
  - ConversationRuntimeHooksFactory
  - ConversationRuntimeRegistryOptions
  - ConversationRuntimeRegistry
depends_on:
  - src/constants.ts
  - src/stateStore/context/contextStore.ts
  - src/stateStore/lineStore.ts
  - src/stateStore/messageStore.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/harness/harnessTypes.ts
  - src/stateStore/conversationStore.ts
  - src/ui/sidePanel/components/promptInput/config.ts
used_by_count: 3
used_by:
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 224a798fd257
---

# `src/stateStore/conversationRuntimeRegistry.ts`

## Purpose
Isolates live per-thread runtime state (`MessageStore`, `ContextStore`, `LineStore`, harness options, in-flight turn tracking, pending approvals/questions, tool diffs, monotonic `deltaSeq`, and per-thread FIFO `lifecycleQueue`) keyed by `conversationId` so background conversations stream and queue interactions without corrupting the active thread.
- **Out of scope:** Durable disk/index persistence (`src/stateStore/conversationStore.ts`) and harness subprocess pooling (`src/harness/harnessSessionManager.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `getOrCreate(conversationId)`: Lazily creates a `ConversationRuntime`, attaches persistence hooks via `createMessageHooks`, and prunes oldest idle runtimes beyond `maxCachedRuntimes` (default `HARNESS_CONFIG.MAX_CACHED_RUNTIMES = 20`) while protecting active, streaming, pending-interaction, and context-holding threads.
- `hydrateMessagesIfNeeded(conversationId, thread)`: Populates `runtime.messageStore` and persisted harness metadata at most once (`messagesHydrated = true`), preventing stale disk snapshots from clobbering live streaming turns.
- `getActivityStatus(conversationId)`: Returns deterministic priority status (`awaiting_approval` > `awaiting_question` > `streaming` > `connecting` > `error` > `idle`).
- `nextDeltaSeq(conversationId, messageId)` / `getSyncedDeltaSeqSnapshot(conversationId)`: Tracks monotonic per-message streaming sequence numbers for webview `A -> B -> A` delta deduplication.
- `enqueueLifecycle(conversationId, task)`: Serializes async lifecycle operations per conversation without blocking sibling threads.
- `disposeRuntime(conversationId)` / `disposeAll()`: Detaches `MessageStore` hooks and clears all per-thread stores and maps.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ConversationActivityStatus` | type | _local / re-exported_ |
| `QueuedSwitchTarget` | interface | _local / re-exported_ |
| `ConversationRuntime` | interface | `src/ui/sidePanel/harnessMessageHandler.ts` |
| `ConversationRuntimeHooksFactory` | type | _local / re-exported_ |
| `ConversationRuntimeRegistryOptions` | interface | _local / re-exported_ |
| `ConversationRuntimeRegistry` | class | `src/ui/sidePanel/conversationMessageHandler.ts`; `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler`, `HarnessMessageHandler.constructor()`, `HarnessMessageHandler.getRuntimeRegistry()`, `module`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider`, `ZolariSidePanelProvider.constructor()`) |
| `.constructor` | `(options?: ConversationRuntimeRegistryOptions)` | *constructed via `ConversationRuntimeRegistry`* |
| `.setActiveConversationId` | `(conversationId: string \| undefined) -> void` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.activateConversation()`, `HarnessMessageHandler.ensureActiveConversationId()`, `HarnessMessageHandler.performHydration()`) |
| `.getActiveConversationId` | `() -> string \| undefined` | _internal / unused_ |
| `.setMessageHooksFactory` | `(factory?: ConversationRuntimeHooksFactory) -> void` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.constructor()`, `HarnessMessageHandler.dispose()`) |
| `.get` | `(conversationId: string) -> ConversationRuntime \| undefined` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleCreateConversation()`, `ConversationMessageHandler.handleDeleteConversation()`, `ConversationMessageHandler.toSummaryView()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.flushPendingCheckpointsSync()`, `HarnessMessageHandler.handleCancelQueuedSwitch()`, `HarnessMessageHandler.handleDownloadHarnessResponse()`, `HarnessMessageHandler.handleHarnessEvent()`, `HarnessMessageHandler.handleOpenDiffPreview()`, `HarnessMessageHandler.handleOpenHarnessResponseInEditor()`, +6) |
| `.getOrCreate` | `(conversationId: string) -> ConversationRuntime` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.activateFallbackConversation()`, `ConversationMessageHandler.handleCreateConversation()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.activateConversation()`, `HarnessMessageHandler.handlePromptSubmission()`, `HarnessMessageHandler.handleRunArenaCompare()`, `HarnessMessageHandler.handleSelectHarness()`, `HarnessMessageHandler.handleSetHarnessOption()`, `HarnessMessageHandler.handleTestHarnessConnection()`, +2); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getChatSelectionStore()`, `ZolariSidePanelProvider.getContextStore()`, `ZolariSidePanelProvider.getMessageStore()`, `ZolariSidePanelProvider.handleSendMessage()`, `ZolariSidePanelProvider.handleWebviewMessage()`, `ZolariSidePanelProvider.postAttachedContextSync()`, +1) |
| `.hydrateMessagesIfNeeded` | `(conversationId: string, thread: ConversationThread) -> ConversationRuntime` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.activateConversation()`, `HarnessMessageHandler.ensureActiveConversationId()`, `HarnessMessageHandler.ensureConversationHydrated()`, `HarnessMessageHandler.performHydration()`) |
| `.getActivityStatus` | `(conversationId: string) -> ConversationActivityStatus` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.toSummaryView()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleHarnessEvent()`) |
| `.hasPendingInteraction` | `(conversationId: string) -> boolean` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleDeleteConversation()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.constructor()`) |
| `.isEvictable` | `(conversationId: string, activeConversationId?: string \| undefined) -> boolean` | _internal / unused_ |
| `.nextDeltaSeq` | `(conversationId: string, messageId: string) -> number` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleHarnessEvent()`, `HarnessMessageHandler.handlePromptSubmission()`, `HarnessMessageHandler.verifyAndPatchToolLocations()`) |
| `.getSyncedDeltaSeqSnapshot` | `(conversationId: string) -> Record<string, number>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.activateConversation()`) |
| `.enqueueLifecycle` | `(conversationId: string, task: () => Promise<T>) -> Promise<T>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleSelectHarness()`, `HarnessMessageHandler.handleSetHarnessOption()`) |
| `.listAll` | `() -> readonly ConversationRuntime[]` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleOpenDiffPreview()`) |
| `.findConversationByApprovalRequestId` | `(requestId: string) -> string \| undefined` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleResolveToolApproval()`) |
| `.findConversationByQuestionRequestId` | `(requestId: string) -> string \| undefined` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleResolveAgentQuestion()`) |
| `.disposeRuntime` | `(conversationId: string) -> void` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.commitPermanentDelete()`) |
| `.disposeAll` | `() -> void` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.dispose()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `HARNESS_CONFIG`, `LOG_SCOPES`
  - `src/stateStore/context/contextStore.ts` — `ContextStore`
  - `src/stateStore/lineStore.ts` — `LineStore`
  - `src/stateStore/messageStore.ts` — `MessageStore`, `MessageStoreMutationHooks`, `ToolCallDiff`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/harness/harnessTypes.ts` — `HarnessAuthMethod`, `HarnessId`
  - `src/stateStore/conversationStore.ts` — `ConversationThread`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `AgentQuestionViewModel`, `HarnessConnectionState`, `ToolApprovalViewModel`, `ToolCallViewModel`
<!-- AUTO:DEPS:END -->
