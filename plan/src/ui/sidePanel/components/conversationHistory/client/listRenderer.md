---
source: src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts
runtime: webview
layer: webview-ui
domain: side-panel-host
tier: standard
status: active
stability: internal
summary: XSS-safe DOM renderer for Conversation History grouped thread cards, WAI-ARIA list items, attention banner, inline busy-delete confirmation, and 5s Undo toast.
keywords: [conversation-history, dom-renderer, aria-list, undo-toast, attention-banner]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - HistoryRendererCallbacks
  - renderConversationHistory
depends_on:
  - src/constants.ts
  - src/ui/sidePanel/components/conversationHistory/client/state.ts
  - src/ui/sidePanel/components/conversationHistory/icons.ts
type_depends_on:
  - src/ui/sidePanel/components/conversationHistory/config.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/components/conversationHistory/client.ts
doc_hash: 0becb9b4e472
---

# `src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts`

## Purpose
Renders grouped conversation cards using accessible `role="list"` / `role="listitem"` structure (primary full-row `<button aria-current>` + sibling hover/focus action buttons for Rename, Pin, and Delete), background attention banners, inline `"Stop & Delete?"` confirmation for streaming threads, and non-blocking soft-delete Undo toasts.

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `HistoryRendererCallbacks` | interface | _local / re-exported_ |
| `renderConversationHistory` | `(elements: ..., state: ConversationHistoryState, callbacks: HistoryRendererCallbacks) -> void` | `src/ui/sidePanel/components/conversationHistory/client.ts` (`render()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `UI_TEXT`
  - `src/ui/sidePanel/components/conversationHistory/client/state.ts` — `ConversationHistoryState`, `formatRelativeTime`, `groupConversations`
  - `src/ui/sidePanel/components/conversationHistory/icons.ts` — `CONVERSATION_HISTORY_ICONS`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/conversationHistory/config.ts` — `ConversationSummaryView`
<!-- AUTO:DEPS:END -->
