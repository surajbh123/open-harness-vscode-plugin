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
  - PromptOptionValue
  - ChatMessageStatus
  - ToolCallKind
  - ToolCallStatus
  - ToolCallLocation
  - ToolCallDiff
  - ToolCallRecord
  - PlanStepRecord
  - MessageUsageRecord
  - ChatMessage
  - UserMessage
  - AddMessageContextOptions
  - AssistantPlaceholderMeta
  - FinalizeMessageTiming
  - MessageTurnStatePatch
  - MessageStore
depends_on:
  - src/constants.ts
  - src/stateStore/context/index.ts
  - src/stateStore/lineStore.ts
  - src/utils/logger/logger.ts
used_by:
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/arenaRunner.ts
  - src/harness/crossHarnessHandoff.ts
  - src/harness/harnessSessionManager.ts
  - src/harness/harnessTypes.ts
  - src/stateStore/conversationStore.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts
  - src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts
  - src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
doc_hash: b8534f8ac9ff
---

# `src/stateStore/messageStore.ts`

## Purpose
Maintains the active conversation thread's in-memory `ChatMessage[]` list (both user prompts and live-streaming assistant turns), supporting high-frequency token/thought deltas, structured turn metadata patches, and turn-finalization notifications.
- **Out of scope:** Multi-thread persistence across reloads (`src/stateStore/conversationStore.ts`), pending composer context staging (`src/stateStore/context/contextStore.ts`), and harness streaming event translation (`src/harness/harnessSessionManager.ts`).

## State Machine & Lifecycle
- **Message statuses (`ChatMessageStatus`):**
  - User messages (`addMessage`): Created directly as `status: 'completed'`.
  - Assistant turns (`createAssistantPlaceholder`): `streaming` --(`finalizeMessage`)--> `completed` | `cancelled` | `error`.
- **Finalization hook:** `setOnMessageFinalized(listener?)` registers a single callback invoked by `finalizeMessage()` after status/error updates and summary logging (used to persist completed turns into `ConversationStore`).

## Public Contract & References
### Behaviour & Side Effects
- `addMessage(text, selectedOptions?, attachedSelections?, contextOptions?)`: Trims `text` (throws if empty), adjusts `inlineMentions` offsets for stripped leading whitespace and discards invalid/overlapping spans via `normalizeInlineMentions`, defensively clones `selectedOptions`, `attachedSelections`, `attachedContext`, and `references`, appends a `status: 'completed'` message (default `role: 'user'`), and logs a compact metadata summary.
- `createAssistantPlaceholder(meta)`: Appends an empty `role: 'assistant'`, `status: 'streaming'` message stamped with `harnessId`, `externalSessionId`, `turnId`, and `modelId` without failing on empty initial text.
- `appendMessageDelta(messageId, kind, delta)`: Appends `'text'` or `'thought'` deltas directly in place without emitting logs; silently no-ops if `delta` is empty or `messageId` is not found.
- `updateMessageTurnState(messageId, patch)`: Defensively clones and replaces any defined `toolCalls`, `planSteps`, `usage`, `references`, `completedAt`, `durationMs`, or `firstTokenMs` fields on the target message; silently no-ops if `messageId` is absent.
- `finalizeMessage(messageId, status, errorMessage?, timing?)`: Sets terminal `status` (`completed` | `cancelled` | `error`), optional `errorMessage`, and completion timing metrics (`completedAt`, `durationMs` computed from `completedAt - timestamp` unless supplied, and optional `firstTokenMs`), emits one `logger.info` summary, invokes `onMessageFinalized`, and returns the updated message.
- `replaceMessages(messages)`: Clears `storedMessages` in place and populates shallow clones (`{ ...msg }`) when hydrating a persisted thread from `ConversationStore`.
- `getMessages()` / `getMessageById(messageId)` / `clearMessages()`: `getMessages()` returns a shallow array copy; `getMessageById()` returns the live message reference or `undefined`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `PromptOptionValue` | type | `src/harness/harnessTypes.ts`, `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`, `src/ui/sidePanel/components/promptInput/client/state/composerState.ts`, `src/ui/sidePanel/components/promptInput/config.ts` |
| `ChatMessageStatus` | type | `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts`, `src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts`, `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`, `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` |
| `ToolCallKind` | type | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/harnessTypes.ts` |
| `ToolCallStatus` | type | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/harnessTypes.ts` |
| `ToolCallLocation` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/harnessTypes.ts` |
| `ToolCallDiff` | interface | `src/harness/harnessTypes.ts`, `src/ui/sidePanel/harnessMessageHandler.ts` |
| `ToolCallRecord` | interface | `src/harness/arenaRunner.ts`, `src/harness/harnessSessionManager.ts` |
| `PlanStepRecord` | interface | `src/harness/crossHarnessHandoff.ts`, `src/harness/harnessTypes.ts` |
| `MessageUsageRecord` | interface | `src/harness/arenaRunner.ts`, `src/harness/harnessTypes.ts`, `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts`, `src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts`, `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` |
| `ChatMessage` | interface | `src/harness/crossHarnessHandoff.ts`, `src/stateStore/conversationStore.ts`, `src/ui/sidePanel/harnessMessageHandler.ts` |
| `UserMessage` | type | `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`, `src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts`, `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`, `src/ui/sidePanel/components/promptInput/config.ts` |
| `AddMessageContextOptions` | interface | _local / re-exported_ |
| `AssistantPlaceholderMeta` | interface | _local / re-exported_ |
| `FinalizeMessageTiming` | interface | _local / re-exported_ |
| `MessageTurnStatePatch` | type | _local / re-exported_ |
| `MessageStore` | class | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.handleAdapterEvent()`, `HarnessSessionManager.sendPrompt()`, `module`); `src/ui/sidePanel/harnessMessageHandler.ts`; `src/ui/sidePanel/index.ts` (`registerSidePanel()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider`, `ZolariSidePanelProvider.constructor()`, `ZolariSidePanelProvider.getMessageStore()`) |
| `.setOnMessageFinalized` | `(listener?: (message: ChatMessage) => void) -> void` | _internal / unused_ |
| `.addMessage` | `(4 params) -> ChatMessage` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleWebviewMessage()`) |
| `.createAssistantPlaceholder` | `(meta: AssistantPlaceholderMeta) -> ChatMessage` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleRunArenaCompare()`, `HarnessMessageHandler.recordErrorAssistantMessage()`) |
| `.appendMessageDelta` | `(messageId: string, kind: 'text' \| 'thought', delta: string) -> void` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.flushDeltaBuffer()`, `HarnessSessionManager.handleAdapterEvent()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleRunArenaCompare()`) |
| `.updateMessageTurnState` | `(messageId: string, patch: MessageTurnStatePatch) -> void` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.handleAdapterEvent()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleRunArenaCompare()`) |
| `.finalizeMessage` | `(4 params) -> ChatMessage` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.handleAdapterEvent()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleRunArenaCompare()`, `HarnessMessageHandler.recordErrorAssistantMessage()`) |
| `.getMessageById` | `(messageId: string) -> ChatMessage \| undefined` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.handleAdapterEvent()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleDownloadHarnessResponse()`, `HarnessMessageHandler.handleHarnessEvent()`, `HarnessMessageHandler.handleOpenHarnessResponseInEditor()`, `HarnessMessageHandler.handlePromptSubmission()`) |
| `.replaceMessages` | `(messages: readonly ChatMessage[]) -> void` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.hydrateConversationIfNeeded()`) |
| `.getMessages` | `() -> readonly ChatMessage[]` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.hydrateConversationIfNeeded()`, `HarnessMessageHandler.syncToWebview()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleWebviewMessage()`, `ZolariSidePanelProvider.postMessagesSync()`) |
| `.clearMessages` | `() -> void` | _internal / unused_ |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/stateStore/context/index.ts` — `ChatMessageRole`, `ContextReference`, `InlineMentionSpan`
  - `src/stateStore/lineStore.ts` — `SelectedLineChunk`
  - `src/utils/logger/logger.ts` — `logger`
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
- **Code siblings:** `ChatMessage` is persisted by `src/stateStore/conversationStore.ts`, rendered by side-panel chat UI modules under `src/ui/sidePanel/`, and updated during turns by `src/ui/sidePanel/sidePanelProvider.ts` / `src/ui/sidePanel/harnessMessageHandler.ts`.
- **Migration:** Adding or renaming fields on `ChatMessage`, `ToolCallRecord`, `PlanStepRecord`, or `MessageUsageRecord` affects existing transcripts persisted in `storageUri/conversations/<id>.json`.
