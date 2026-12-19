---
source: src/ui/sidePanel/components/conversationHistory/markup.ts
runtime: extension-host
layer: markup
domain: side-panel-host
tier: minimal
status: active
stability: internal
summary: Builds the static HTML shell for the Conversation History full-pane view with reserved search slot, attention banner, list container, and undo toast.
keywords: [markup, conversation-history, xss-escaping, aria]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getConversationHistoryMarkup
depends_on:
  - src/ui/sidePanel/components/conversationHistory/config.ts
  - src/ui/sidePanel/components/conversationHistory/icons.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/conversationHistory/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 15842390dff2
---

# `src/ui/sidePanel/components/conversationHistory/markup.ts`

## Purpose
Renders the server-side HTML skeleton (`#conversation-history-view`) embedded in `ZolariSidePanelProvider.getHtmlForWebview()`, reserving `#conversation-history-search-slot` for search/filtering.

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getConversationHistoryMarkup` | `(config?: ConversationHistoryConfig) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/conversationHistory/config.ts` — `ConversationHistoryConfig`, `DEFAULT_CONVERSATION_HISTORY_CONFIG`
  - `src/ui/sidePanel/components/conversationHistory/icons.ts` — `CONVERSATION_HISTORY_ICONS`
<!-- AUTO:DEPS:END -->
