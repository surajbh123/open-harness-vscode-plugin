---
source: src/ui/sidePanel/components/conversationHistory/client/state.ts
runtime: webview
layer: state
domain: side-panel-host
tier: standard
status: active
stability: internal
summary: Client-side Conversation History state factory, Pinned and time-bucket grouping selectors, and compact relative timestamp formatter.
keywords: [conversation-history, grouping, relative-time, state]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ConversationHistoryGroup
  - UndoToastState
  - ConversationHistoryState
  - createConversationHistoryState
  - formatRelativeTime
  - groupConversations
depends_on: []
type_depends_on:
  - src/stateStore/conversationSearchTypes.ts
  - src/ui/sidePanel/components/conversationHistory/config.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/conversationHistory/client.ts
  - src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts
doc_hash: 0ff20bf7b052
---

# `src/ui/sidePanel/components/conversationHistory/client/state.ts`

## Purpose
Provides pure client-side state creation (`createConversationHistoryState`), Pinned + Today / Yesterday / Previous 7 Days / Older grouping (`groupConversations`), and relative timestamp formatting (`formatRelativeTime`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ConversationHistoryGroup` | interface | _local / re-exported_ |
| `UndoToastState` | interface | _local / re-exported_ |
| `ConversationHistoryState` | interface | `src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts` |
| `createConversationHistoryState` | `(config: ConversationHistoryConfig, pinnedOnly?) -> ConversationHistoryState` | `src/ui/sidePanel/components/conversationHistory/client.ts` |
| `formatRelativeTime` | `(timestampMs: number, nowMs?) -> string` | `src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts` (`buildConversationRow()`) |
| `groupConversations` | `(conversations: readonly ConversationSummaryView[], pinnedOnly: boolean, nowMs?) -> ConversationHistoryGroup[]` | `src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts` (`renderConversationHistory()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/stateStore/conversationSearchTypes.ts` — `ConversationSearchHit`
  - `src/ui/sidePanel/components/conversationHistory/config.ts` — `BackgroundConversationSummary`, `ConversationHistoryConfig`, `ConversationSummaryView`
<!-- AUTO:DEPS:END -->
