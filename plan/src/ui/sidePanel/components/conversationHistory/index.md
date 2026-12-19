---
source: src/ui/sidePanel/components/conversationHistory/index.ts
runtime: extension-host
layer: webview-host
domain: side-panel-host
tier: minimal
status: active
stability: public-api
summary: Public barrel re-exporting Conversation History config types, defaults, icons, markup, script, and style builders.
keywords: [barrel-export, conversation-history]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - DEFAULT_CONVERSATION_HISTORY_CONFIG
  - BackgroundConversationSummary
  - ConversationActivityStatus
  - ConversationHistoryConfig
  - ConversationHistoryExtensionToWebviewMessage
  - ConversationHistoryWebviewToExtensionMessage
  - ConversationSummaryView
  - CONVERSATION_HISTORY_ICONS
  - getConversationHistoryMarkup
  - getConversationHistoryScript
  - getConversationHistoryStyles
depends_on:
  - src/ui/sidePanel/components/conversationHistory/config.ts
  - src/ui/sidePanel/components/conversationHistory/icons.ts
  - src/ui/sidePanel/components/conversationHistory/markup.ts
  - src/ui/sidePanel/components/conversationHistory/script.ts
  - src/ui/sidePanel/components/conversationHistory/styles.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: df18ac68b90a
---

# `src/ui/sidePanel/components/conversationHistory/index.ts`

## Purpose
Re-exports the extension-host public surface for the Conversation History side-panel component.

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/conversationHistory/config.ts`: `DEFAULT_CONVERSATION_HISTORY_CONFIG`, `BackgroundConversationSummary`, `ConversationActivityStatus`, `ConversationHistoryConfig`, `ConversationHistoryExtensionToWebviewMessage`, `ConversationHistoryWebviewToExtensionMessage`, `ConversationSummaryView`
- From `src/ui/sidePanel/components/conversationHistory/icons.ts`: `CONVERSATION_HISTORY_ICONS`
- From `src/ui/sidePanel/components/conversationHistory/markup.ts`: `getConversationHistoryMarkup`
- From `src/ui/sidePanel/components/conversationHistory/script.ts`: `getConversationHistoryScript`
- From `src/ui/sidePanel/components/conversationHistory/styles.ts`: `getConversationHistoryStyles`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/conversationHistory/config.ts` — `BackgroundConversationSummary`, `ConversationActivityStatus`, `ConversationHistoryConfig`, `ConversationHistoryExtensionToWebviewMessage`, `ConversationHistoryWebviewToExtensionMessage`, `ConversationSummaryView`, `DEFAULT_CONVERSATION_HISTORY_CONFIG`
  - `src/ui/sidePanel/components/conversationHistory/icons.ts` — `CONVERSATION_HISTORY_ICONS`
  - `src/ui/sidePanel/components/conversationHistory/markup.ts` — `getConversationHistoryMarkup`
  - `src/ui/sidePanel/components/conversationHistory/script.ts` — `getConversationHistoryScript`
  - `src/ui/sidePanel/components/conversationHistory/styles.ts` — `getConversationHistoryStyles`
<!-- AUTO:DEPS:END -->
