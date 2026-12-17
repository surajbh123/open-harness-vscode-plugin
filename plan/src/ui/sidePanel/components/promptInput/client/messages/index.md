# `src/ui/sidePanel/components/promptInput/client/messages/index.ts`

## Purpose
Barrel export for `#message-list` rendering modules (user message inline references, reference rows, streaming assistant turns, tool/diff cards, inline approval/question cards, and list controller).

## Exports
- From `./approvalCardRenderer`: `renderAgentQuestionCard`, `renderToolApprovalCard`.
- From `./assistantTurnRenderer`: `appendAssistantTurnTextDelta`, `appendAssistantTurnThoughtDelta`, `finalizeAssistantTurnElement`, `markAssistantTurnThinking`, `renderAssistantTurnElement`, `renderHarnessAuthBanner`, `updateAssistantTurnPlan`.
- From `./inlineRefsRenderer`: `renderMessageTextWithInlineRefs`.
- From `./messageListController`: `MessageListController`, `createMessageListController`.
- From `./referenceRowsRenderer`: `renderQuickActionRows`, `renderUserContextRows`.
- From `./toolCallCardRenderer`: `renderToolCallCard`, `upsertToolCallCard`.
