---
source: src/ui/sidePanel/components/promptInput/client/messages/index.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Barrel re-exports for the message-list renderers and message list controller.
keywords: [messages, message-list, barrel, webview-ui, renderers]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - renderAgentQuestionCard
  - renderToolApprovalCard
  - appendAssistantTurnTextDelta
  - appendAssistantTurnThoughtDelta
  - finalizeAssistantTurnElement
  - markAssistantTurnThinking
  - renderAssistantTurnElement
  - renderHarnessAuthBanner
  - updateAssistantTurnPlan
  - updateAssistantTurnUsage
  - renderMessageTextWithInlineRefs
  - MessageListController
  - createMessageListController
  - renderQuickActionRows
  - renderUserContextRows
  - renderToolCallCard
  - upsertToolCallCard
depends_on:
  - src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts
  - src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/components/promptInput/client.ts
doc_hash: 0f407b8f0106
---

# `src/ui/sidePanel/components/promptInput/client/messages/index.ts`

## Purpose
Re-exports the `#message-list` webview rendering modules (approval/question cards, streaming assistant turns, inline user reference pills, reference rows, tool call cards, and `createMessageListController`) behind a single entry point.
- **Out of scope:** Individual DOM renderers and list state orchestration live in the sibling modules under `src/ui/sidePanel/components/promptInput/client/messages/`.

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts`: `renderAgentQuestionCard`, `renderToolApprovalCard`
- From `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`: `appendAssistantTurnTextDelta`, `appendAssistantTurnThoughtDelta`, `finalizeAssistantTurnElement`, `markAssistantTurnThinking`, `renderAssistantTurnElement`, `renderHarnessAuthBanner`, `updateAssistantTurnPlan`, `updateAssistantTurnUsage`
- From `src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts`: `renderMessageTextWithInlineRefs`
- From `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`: `MessageListController`, `createMessageListController`
- From `src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts`: `renderQuickActionRows`, `renderUserContextRows`
- From `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`: `renderToolCallCard`, `upsertToolCallCard`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts` — `renderAgentQuestionCard`, `renderToolApprovalCard`
  - `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` — `appendAssistantTurnTextDelta`, `appendAssistantTurnThoughtDelta`, `finalizeAssistantTurnElement`, `markAssistantTurnThinking`, `renderAssistantTurnElement`, `renderHarnessAuthBanner`, `updateAssistantTurnPlan`, `updateAssistantTurnUsage`
  - `src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts` — `renderMessageTextWithInlineRefs`
  - `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` — `createMessageListController`, `MessageListController`
  - `src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts` — `renderQuickActionRows`, `renderUserContextRows`
  - `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` — `renderToolCallCard`, `upsertToolCallCard`
<!-- AUTO:DEPS:END -->
