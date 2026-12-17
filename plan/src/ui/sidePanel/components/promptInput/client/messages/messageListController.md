# `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`

## Purpose
Manages `#message-list` DOM rendering for user messages, live streaming assistant turns, collapsible thinking accordions, plan checklists, tool/diff cards, inline approval/question cards, 1-click `terminal-auth` login banners, empty state visibility, and auto-scroll.

## Exports
- `MessageListController`:
  - `appendMessage(message: UserMessage): void`
  - `syncMessages(messages: readonly UserMessage[] | undefined): void`
  - `handleTurnStarted(messageId, turnId, harnessId, placeholder?): void`
  - `appendAssistantTextDelta(messageId, delta): void`
  - `appendAssistantThoughtDelta(messageId, delta): void`
  - `updateTurnPlan(messageId, steps): void`
  - `updateToolCall(messageId, toolCall): void`
  - `showToolApproval(messageId, request): void`
  - `showAgentQuestion(messageId, request): void`
  - `completeAssistantTurn(messageId, status, finalMessage?, errorMessage?): void`
  - `syncAuthBanner(snapshot: HarnessStateSnapshot): void`
- `createMessageListController(state, messageListEl, emptyState, vscode): MessageListController`
