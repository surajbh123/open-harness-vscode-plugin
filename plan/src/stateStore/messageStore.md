---
source: src/stateStore/messageStore.ts
runtime: extension-host
layer: state
domain: state
tier: standard
status: active
stability: public-api
summary: In-memory store for active conversation user messages and live-streaming assistant turns with delta-safe mutations.
keywords: [message-store, chat-messages, streaming, tool-calls, inline-mentions, state]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - MessageStoreMutationHooks
  - cloneChatMessage
  - MessageStore
  - AddMessageContextOptions
  - ArenaMessageMeta
  - AssistantPlaceholderMeta
  - ChatMessage
  - ChatMessageInterruptedReason
  - ChatMessageStatus
  - ChatSystemEvent
  - FinalizeMessageTiming
  - MessageTurnStatePatch
  - MessageUsageRecord
  - PlanStepRecord
  - PromptOptionValue
  - ToolCallDiff
  - ToolCallKind
  - ToolCallLocation
  - ToolCallRecord
  - ToolCallStatus
  - UserMessage
depends_on:
  - src/constants.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/stateStore/context/index.ts
  - src/stateStore/lineStore.ts
  - src/stateStore/messageTypes.ts
used_by_count: 12
used_by:
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/adapters/gooseStreamJsonAdapter.ts
  - src/harness/arenaRunner.ts
  - src/harness/crossHarnessHandoff.ts
  - src/harness/harnessSessionManager.ts
  - src/harness/harnessTypes.ts
  - src/stateStore/conversationRuntimeRegistry.ts
  - src/stateStore/conversationStore.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
doc_hash: a9bfa84204b2
---

# `src/stateStore/messageStore.ts`

## Purpose
Maintains the active conversation thread's in-memory `ChatMessage[]` list (both user prompts and live-streaming assistant turns), supporting high-frequency token/thought deltas, structured turn metadata patches, and turn-finalization notifications.
- **Out of scope:** Shared browser-safe chat message and turn type definitions (`src/stateStore/messageTypes.ts`), multi-thread persistence across reloads (`src/stateStore/conversationStore.ts`), pending composer context staging (`src/stateStore/context/contextStore.ts`), and harness streaming event translation (`src/harness/harnessSessionManager.ts`).

## State Machine & Lifecycle
- **Message statuses (`ChatMessageStatus`):**
  - User messages (`addMessage`) and system dividers (`addSystemMessage` / `replaceTrailingSystemEvent`): Created directly as `status: 'completed'`.
  - Assistant turns (`createAssistantPlaceholder`): `streaming` --(`finalizeMessage`)--> `completed` | `cancelled` | `interrupted` | `error`.
- **Unified mutation hooks (`MessageStoreMutationHooks`):** `setMutationHooks(hooks?)` registers `onMessageAdded`, zero-allocation `onDeltaDirty`, `onMessageMutated(msg, 'turn_state' | 'enrichment')`, and `onMessageFinalized`; legacy `setOnMessageFinalized(listener?)` remains supported.

## Public Contract & References
### Behaviour & Side Effects
- `cloneChatMessage(message)`: Deep-clones a `ChatMessage` across all nested arrays and metadata records (`selectedOptions`, `attachedSelections`, `attachedContext`, `inlineMentions`, `references`, `systemEvent`, `arenaMeta`, `toolCalls`, `planSteps`, `usage`).
- `addMessage(text, selectedOptions?, attachedSelections?, contextOptions?)`: Trims `text` (throws if empty), normalizes `inlineMentions`, defensively clones attached context/selections, appends a `status: 'completed'` message, logs a compact summary, and fires `onMessageAdded`.
- `addSystemMessage(text, systemEvent)` / `replaceTrailingSystemEvent(text, systemEvent)`: Appends or replaces a trailing `role: 'system'` divider with `ChatSystemEvent` metadata without throwing on empty text, firing `onMessageAdded`.
- `createAssistantPlaceholder(meta)`: Appends an empty `role: 'assistant'`, `status: 'streaming'` message stamped with harness/model/session/arena metadata and fires `onMessageAdded`.
- `appendMessageDelta(messageId, kind, delta)`: Appends `'text'` or `'thought'` deltas in place with zero logging and fires lightweight `onDeltaDirty(messageId)`.
- `updateMessageTurnState(messageId, patch)`: Defensively clones and patches structured turn fields (`toolCalls`, `planSteps`, `usage`, `references`, `completedAt`, `durationMs`, `firstTokenMs`, `thinkingDurationMs`, `harnessDisplayName`, `modelId`, `modelLabel`, `arenaMeta`) and fires `onMessageMutated(msg, 'turn_state')`.
- `patchToolCallLocations(messageId, toolCallId, locations)`: Patches host-verified `displayPath`/`verified` locations onto a tool call and fires `onMessageMutated(msg, 'enrichment')`.
- `setMessageSentPrompt(messageId, sentPrompt, harnessId?)`: Records the exact prompt payload dispatched to the harness onto a stored user message (backfilling `harnessId` if unset) and fires `onMessageMutated(msg, 'enrichment')`.
- `mergeMessageUsage(messageId, usage)`: Merges late-arriving token/cost usage metrics onto a message (even after `turn.completed`) and fires `onMessageMutated(msg, 'enrichment')`.
- `finalizeMessage(messageId, status, errorMessage?, timing?)`: Sets terminal `status` (`completed` | `cancelled` | `interrupted` | `error`), optional `errorMessage`, `thinkingDurationMs`, `interruptedReason`, and completion timing metrics, logs one summary, and fires `onMessageFinalized` with a deep clone.
- `replaceMessages(messages)`: Clears `storedMessages` in place and populates deep clones via `cloneChatMessage()`.
- `getMessages()` / `getMessageById(messageId)` / `clearMessages()`: `getMessages()` returns a shallow array copy; `getMessageById()` returns the live message reference or `undefined`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `MessageStoreMutationHooks` | interface | `src/stateStore/conversationRuntimeRegistry.ts` |
| `cloneChatMessage` | `(message: ChatMessage) -> ChatMessage` | `src/stateStore/conversationStore.ts` (`ConversationStore.buildThreadSnapshot()`, `ConversationStore.checkpointMessage()`, `ConversationStore.saveMessages()`, `ConversationStore.upsertMessage()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.emitOrCollapseSwitchDivider()`, `HarnessMessageHandler.flushPendingCheckpointsSync()`, `HarnessMessageHandler.handleHarnessEvent()`, `HarnessMessageHandler.handlePromptSubmission()`, `HarnessMessageHandler.prepareMessagesForWebview()`, `HarnessMessageHandler.scheduleCheckpointTimer()`) |
| `MessageStore` | class | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.handleAdapterEvent()`, `HarnessSessionManager.sendPrompt()`, `module`); `src/stateStore/conversationRuntimeRegistry.ts` (`ConversationRuntimeRegistry.getOrCreate()`, `module`); `src/ui/sidePanel/harnessMessageHandler.ts`; `src/ui/sidePanel/index.ts` (`registerSidePanel()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider`, `ZolariSidePanelProvider.constructor()`, `ZolariSidePanelProvider.getMessageStore()`) |
| `.setMutationHooks` | `(hooks?: MessageStoreMutationHooks) -> void` | `src/stateStore/conversationRuntimeRegistry.ts` (`ConversationRuntimeRegistry.disposeRuntime()`, `ConversationRuntimeRegistry.getOrCreate()`, `ConversationRuntimeRegistry.setMessageHooksFactory()`) |
| `.setOnMessageFinalized` | `(listener?: (message: ChatMessage) => void) -> void` | _internal / unused_ |
| `.addMessage` | `(text, selectedOptions?, attachedSelections?, contextOptions?) -> ChatMessage` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleRunArenaCompare()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleSendMessage()`) |
| `.addSystemMessage` | `(text: string, systemEvent: ChatSystemEvent) -> ChatMessage` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleHarnessEvent()`) |
| `.replaceTrailingSystemEvent` | `(text: string, systemEvent: ChatSystemEvent) -> { message: ChatMessage; replaced: boolean; }` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.emitOrCollapseSwitchDivider()`) |
| `.removeTrailingSystemEvent` | `() -> ChatMessage \| undefined` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.emitOrCollapseSwitchDivider()`) |
| `.createAssistantPlaceholder` | `(meta: AssistantPlaceholderMeta) -> ChatMessage` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleRunArenaCompare()`, `HarnessMessageHandler.recordErrorAssistantMessage()`) |
| `.appendMessageDelta` | `(messageId: string, kind: 'text' \| 'thought', delta: string) -> void` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.flushDeltaBuffer()`, `HarnessSessionManager.handleAdapterEvent()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleRunArenaCompare()`) |
| `.updateMessageTurnState` | `(messageId: string, patch: MessageTurnStatePatch) -> void` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.finalizeInterruptedTurnSync()`, `HarnessSessionManager.handleAdapterEvent()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleRunArenaCompare()`) |
| `.patchToolCallLocations` | `(messageId: string, toolCallId: string, locations: readonly ToolCallLocation[]) -> boolean` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.verifyAndPatchToolLocations()`) |
| `.setMessageSentPrompt` | `(messageId: string, sentPrompt: string, harnessId?: string) -> boolean` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`) |
| `.mergeMessageUsage` | `(messageId: string, usage: Partial<MessageUsageRecord>) -> boolean` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleHarnessEvent()`) |
| `.finalizeMessage` | `(messageId, status, errorMessage?, timing?) -> ChatMessage` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.finalizeInterruptedTurnSync()`, `HarnessSessionManager.handleAdapterEvent()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleRunArenaCompare()`, `HarnessMessageHandler.recordErrorAssistantMessage()`) |
| `.getMessageById` | `(messageId: string) -> ChatMessage \| undefined` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.finalizeInterruptedTurnSync()`, `HarnessSessionManager.handleAdapterEvent()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.flushPendingCheckpointsSync()`, `HarnessMessageHandler.handleDownloadHarnessResponse()`, `HarnessMessageHandler.handleHarnessEvent()`, `HarnessMessageHandler.handleOpenHarnessResponseInEditor()`, `HarnessMessageHandler.handlePromptSubmission()`, `HarnessMessageHandler.scheduleCheckpointTimer()`) |
| `.replaceMessages` | `(messages: readonly ChatMessage[]) -> void` | `src/stateStore/conversationRuntimeRegistry.ts` (`ConversationRuntimeRegistry.hydrateMessagesIfNeeded()`) |
| `.getMessages` | `() -> readonly ChatMessage[]` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.handleAdapterEvent()`, `HarnessSessionManager.sendPrompt()`); `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleCreateConversation()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.activateConversation()`, `HarnessMessageHandler.emitOrCollapseSwitchDivider()`, `HarnessMessageHandler.ensureConversationHydrated()`, `HarnessMessageHandler.handleHarnessEvent()`, `HarnessMessageHandler.handleOpenDiffPreview()`, `HarnessMessageHandler.performHydration()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleSendMessage()`, `ZolariSidePanelProvider.postMessagesSync()`) |
| `.clearMessages` | `() -> void` | `src/stateStore/conversationRuntimeRegistry.ts` (`ConversationRuntimeRegistry.disposeRuntime()`) |

**Re-exports:**
- From `src/stateStore/messageTypes.ts` *(type-only)*: `AddMessageContextOptions`, `ArenaMessageMeta`, `AssistantPlaceholderMeta`, `ChatMessage`, `ChatMessageInterruptedReason`, `ChatMessageStatus`, `ChatSystemEvent`, `FinalizeMessageTiming`, `MessageTurnStatePatch`, `MessageUsageRecord`, `PlanStepRecord`, `PromptOptionValue`, `ToolCallDiff`, `ToolCallKind`, `ToolCallLocation`, `ToolCallRecord`, `ToolCallStatus`, `UserMessage`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/stateStore/context/index.ts` — `ContextReference`, `InlineMentionSpan`
  - `src/stateStore/lineStore.ts` — `SelectedLineChunk`
  - `src/stateStore/messageTypes.ts` — `AddMessageContextOptions`, `ArenaMessageMeta`, `AssistantPlaceholderMeta`, `ChatMessage`, `ChatMessageInterruptedReason`, `ChatMessageStatus`, `ChatSystemEvent`, `FinalizeMessageTiming` *(+10 more)*
- **External packages:** `crypto`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Purely in-memory for the currently active conversation thread; long-term persistence is handled by `ConversationStore` via the `onMessageFinalized` callback and explicit sync calls.

## Error Handling
- **Throws:**
  - `addMessage()` throws `Error('Cannot store an empty message.')` when `text.trim()` is empty.
  - `finalizeMessage()` throws `Error('Message "<id>" not found in MessageStore.')` when `messageId` does not exist.
- **Surfaces to user:** None directly; callers handle thrown errors and render `ChatMessage.errorMessage` in the webview.
- **Logging:** Dev `logger` under `LOG_SCOPES.MESSAGE_STORE` (`info` on `addMessage` and `finalizeMessage`; `debug` on `createAssistantPlaceholder`; zero logging on `appendMessageDelta`).

## Performance & Async Behaviour
- **Zero-log streaming hot path:** `appendMessageDelta()` mutates `message.text` or `message.thoughts` in place with no cloning and no logger calls, avoiding high-frequency serialization overhead during token streaming.

## Invariants & Gotchas
- **Inline mention offset normalization:** `normalizeInlineMentions` shifts `start`/`end` left by the count of trimmed leading whitespace characters, drops out-of-bounds or non-integer spans, sorts ascending by `start`, and greedily drops overlapping spans (`span.start < lastEnd`).
- **Backward-compatible alias:** `UserMessage` is aliased to `ChatMessage` so legacy side-panel modules remain source-compatible while supporting assistant turn fields.
- **Shallow read/replace semantics:** `getMessageById()` returns the stored object directly and `getMessages()` / `replaceMessages()` perform shallow object clones; callers should mutate messages only through `MessageStore` methods.

## Change Coupling
- **Code siblings:** Re-exports all message/turn types from `src/stateStore/messageTypes.ts`; `ChatMessage` is persisted by `src/stateStore/conversationStore.ts`, rendered by side-panel chat UI modules under `src/ui/sidePanel/`, and updated during turns by `src/ui/sidePanel/sidePanelProvider.ts` / `src/ui/sidePanel/harnessMessageHandler.ts`.
- **Migration:** Adding or renaming fields on `ChatMessage`, `ToolCallRecord`, `PlanStepRecord`, or `MessageUsageRecord` affects existing transcripts persisted in `storageUri/conversations/<id>.json`.
