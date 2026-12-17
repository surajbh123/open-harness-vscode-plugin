# `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`

## Purpose
Manages `#message-list` rendering, empty-state toggling, and auto-scroll for `syncMessages` and `messageAdded`.

## Exports
- `MessageListController`: `{ appendMessage, syncMessages }`
- `createMessageListController(state, messageListEl, emptyState, vscode)` — renders user and assistant bubbles with inline clickable pills (`renderMessageTextWithInlineRefs`), stacked `attachedContext` rows (`renderUserContextRows`), `references` quick-action rows (`renderQuickActionRows`), and legacy `attachedSelections` chips when `attachedContext` is absent.
