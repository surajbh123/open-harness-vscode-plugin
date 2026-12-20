---
source: src/stateStore/messageTypes.ts
runtime: shared
layer: shared-types
domain: state
tier: minimal
status: active
stability: public-api
summary: Browser-safe TypeScript interfaces and unions for chat messages, streaming assistant turns, tool calls, plan steps, and usage metrics.
keywords: [chat-messages, shared-types, streaming, tool-calls, usage-metrics]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - PromptOptionValue
  - ChatMessageStatus
  - ChatMessageInterruptedReason
  - ChatSystemEvent
  - ArenaMessageMeta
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
depends_on: []
type_depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/stateStore/lineStore.ts
used_by_count: 25
used_by:
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/adapters/gooseStreamJsonAdapter.ts
  - src/harness/adapters/vscodeLmAdapter.ts
  - src/harness/arenaRunner.ts
  - src/harness/conversationHistoryTransfer.ts
  - src/harness/crossHarnessHandoff.ts
  - src/harness/harnessSessionManager.ts
  - src/harness/harnessTypes.ts
  - src/stateStore/conversationRuntimeRegistry.ts
  - src/stateStore/conversationSearchIndex.ts
doc_hash: 9fa6144ed04e
---

# `src/stateStore/messageTypes.ts`

## Purpose
Defines the shared, browser-safe TypeScript interfaces and union types (`ChatMessage` including `sentPrompt`, `UserMessage`, `ChatSystemEvent`, `ArenaMessageMeta`, `ChatMessageInterruptedReason`, `ToolCallRecord` with `inputPreview`/`outputPreview`, `ToolCallLocation` with `displayPath`/`verified`, `PlanStepRecord`, `MessageUsageRecord`, `ChatMessageStatus` including `'interrupted'`, and streaming mutation helper payloads) shared between extension-host stores/harnesses and webview message renderers.
- **Out of scope:** In-memory active thread storage and streaming mutation methods (`src/stateStore/messageStore.ts`), multi-thread disk persistence (`src/stateStore/conversationStore.ts`), and webview IPC envelope definitions (`src/ui/sidePanel/components/promptInput/config.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `PromptOptionValue` | type | `src/harness/harnessTypes.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/messageStore.ts`, `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`, `src/ui/sidePanel/components/promptInput/client/state/composerState.ts`, `src/ui/sidePanel/components/promptInput/config.ts` |
| `ChatMessageStatus` | type | `src/stateStore/conversationSerializer.ts`, `src/stateStore/messageStore.ts`, `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts`, `src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts`, `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`, `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` |
| `ChatMessageInterruptedReason` | type | _local / re-exported_ |
| `ChatSystemEvent` | interface | `src/stateStore/conversationSerializer.ts`, `src/stateStore/messageStore.ts` |
| `ArenaMessageMeta` | interface | `src/stateStore/conversationSerializer.ts` |
| `ToolCallKind` | type | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/harnessTypes.ts`, `src/stateStore/conversationSerializer.ts` |
| `ToolCallStatus` | type | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/harnessTypes.ts`, `src/stateStore/conversationSerializer.ts` |
| `ToolCallLocation` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/harnessTypes.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/messageStore.ts` |
| `ToolCallDiff` | interface | `src/harness/harnessTypes.ts`, `src/stateStore/conversationRuntimeRegistry.ts`, `src/stateStore/conversationSerializer.ts` |
| `ToolCallRecord` | interface | `src/harness/arenaRunner.ts`, `src/harness/harnessSessionManager.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/messageStore.ts` |
| `PlanStepRecord` | interface | `src/harness/conversationHistoryTransfer.ts`, `src/harness/harnessTypes.ts`, `src/stateStore/conversationSerializer.ts` |
| `MessageUsageRecord` | interface | `src/harness/arenaRunner.ts`, `src/harness/harnessTypes.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/messageStore.ts`, `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts`, `src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts`, `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` |
| `ChatMessage` | interface | `src/harness/conversationHistoryTransfer.ts`, `src/harness/crossHarnessHandoff.ts`, `src/stateStore/conversationSearchIndex.ts`, `src/stateStore/conversationSerializer.ts`, `src/stateStore/conversationStore.ts`, `src/stateStore/messageStore.ts`, `src/stateStore/storage/storageTypes.ts`, `src/ui/sidePanel/conversationSearchService.ts`, *(+1 more)* |
| `UserMessage` | type | `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`, `src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts`, `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`, `src/ui/sidePanel/components/promptInput/config.ts` |
| `AddMessageContextOptions` | interface | `src/stateStore/messageStore.ts` |
| `AssistantPlaceholderMeta` | interface | `src/stateStore/messageStore.ts` |
| `FinalizeMessageTiming` | interface | `src/stateStore/messageStore.ts` |
| `MessageTurnStatePatch` | type | `src/stateStore/messageStore.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ChatMessageRole`, `ContextReference`, `InlineMentionSpan`
  - `src/stateStore/lineStore.ts` — `SelectedLineChunk`
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- **Runtime boundary:** Never import `vscode` or Node built-in modules here; webview client scripts (`tsconfig.webview.json`) and extension-host modules (`tsconfig.json`) both import these contracts directly.
- **Backward-compatible alias:** `UserMessage` aliases `ChatMessage` for existing side-panel renderers and config contracts.

## Change Coupling
- **Code siblings:** Re-exported by `src/stateStore/messageStore.ts`; field changes require matching updates in `src/stateStore/messageStore.ts`, `src/stateStore/conversationStore.ts`, `src/harness/*`, and webview renderers under `src/ui/sidePanel/components/{promptInput,harnessOutput}/`.
