# `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`

## Purpose
Manages `#message-list` DOM rendering for user messages (inline clickable reference pills, stacked attached-context summary rows, quick-action rows), live streaming assistant turn bubbles, 1-click `terminal-auth` login banners, empty state visibility, and auto-scroll.

## Exports
- `MessageListController`:
  - `appendMessage(message: UserMessage): void`
  - `syncMessages(messages: readonly UserMessage[] | undefined): void`
  - `handleTurnStarted(messageId, turnId, harnessId, placeholder?): void`
  - `appendAssistantTextDelta(messageId, delta): void`
  - `appendAssistantThoughtDelta(messageId, delta): void`
  - `completeAssistantTurn(messageId, status, finalMessage?, errorMessage?): void`
  - `syncAuthBanner(snapshot: HarnessStateSnapshot): void`
- `createMessageListController(state, messageListEl, emptyState, vscode): MessageListController`

## Behavior
- Deduplicates rendered bubbles by `dataset.messageId` and delegates `role === 'assistant'` messages to `assistantTurnRenderer.ts`.
- Appends coalesced `assistantTextDelta` chunks in place without rebuilding `#message-list`, updates status to `Thinking…` on `assistantThoughtDelta`, and finalizes bubbles on `turnCompleted`.
- Inserts new messages before any active `.hk-auth-banner` so the login prompt remains anchored at the bottom when `connectionState === 'auth_required'`.
