---
source: src/ui/sidePanel/components/conversationHistory/config.ts
runtime: shared
layer: config
domain: side-panel-host
tier: minimal
status: active
stability: public-api
summary: Shared Conversation History view models, background activity summaries, default copy config, and typed host-webview IPC contracts.
keywords: [conversation-history, ipc, view-model, background-badges, multi-thread]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ConversationActivityStatus
  - ConversationSummaryView
  - BackgroundConversationSummary
  - ConversationHistoryConfig
  - DEFAULT_CONVERSATION_HISTORY_CONFIG
  - ConversationHistoryWebviewToExtensionMessage
  - ConversationHistoryExtensionToWebviewMessage
depends_on:
  - src/constants.ts
type_depends_on:
  - src/stateStore/conversationSearchTypes.ts
used_by_count: 8
used_by:
  - src/ui/sidePanel/components/conversationHistory/client.ts
  - src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts
  - src/ui/sidePanel/components/conversationHistory/client/state.ts
  - src/ui/sidePanel/components/conversationHistory/index.ts
  - src/ui/sidePanel/components/conversationHistory/markup.ts
  - src/ui/sidePanel/components/conversationHistory/script.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 97c92372cd20
---

# `src/ui/sidePanel/components/conversationHistory/config.ts`

## Purpose
Defines browser-safe view models (`ConversationSummaryView`, `BackgroundConversationSummary`, `ConversationActivityStatus`), default UI copy (`DEFAULT_CONVERSATION_HISTORY_CONFIG`), and typed webview↔host IPC message unions for the Conversation History view.

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ConversationActivityStatus` | type | _local / re-exported_ |
| `ConversationSummaryView` | interface | `src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts`, `src/ui/sidePanel/components/conversationHistory/client/state.ts`, `src/ui/sidePanel/conversationMessageHandler.ts` |
| `BackgroundConversationSummary` | interface | `src/ui/sidePanel/components/conversationHistory/client/state.ts`, `src/ui/sidePanel/conversationMessageHandler.ts` |
| `ConversationHistoryConfig` | interface | `src/ui/sidePanel/components/conversationHistory/client.ts`, `src/ui/sidePanel/components/conversationHistory/client/state.ts`, `src/ui/sidePanel/components/conversationHistory/markup.ts`, `src/ui/sidePanel/components/conversationHistory/script.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `DEFAULT_CONVERSATION_HISTORY_CONFIG` | const | `src/ui/sidePanel/components/conversationHistory/client.ts`, `src/ui/sidePanel/components/conversationHistory/markup.ts`, `src/ui/sidePanel/components/conversationHistory/script.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `ConversationHistoryWebviewToExtensionMessage` | type | `src/ui/sidePanel/components/conversationHistory/client.ts`, `src/ui/sidePanel/conversationMessageHandler.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `ConversationHistoryExtensionToWebviewMessage` | type | `src/ui/sidePanel/components/conversationHistory/client.ts`, `src/ui/sidePanel/conversationMessageHandler.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `UI_TEXT`
- **Internal type-only dependencies:**
  - `src/stateStore/conversationSearchTypes.ts` — `ConversationSearchFilters`, `ConversationSearchHit`
<!-- AUTO:DEPS:END -->
