# `src/ui/sidePanel/components/promptInput/client/messages/index.ts`

## Purpose
Barrel export for `#message-list` rendering modules (user message inline references, reference rows, streaming assistant turns, auth banners, and list controller).

## Exports
- From `./assistantTurnRenderer`: `appendAssistantTurnTextDelta`, `finalizeAssistantTurnElement`, `markAssistantTurnThinking`, `renderAssistantTurnElement`, `renderHarnessAuthBanner`.
- From `./inlineRefsRenderer`: `renderMessageTextWithInlineRefs`.
- From `./messageListController`: `MessageListController`, `createMessageListController`.
- From `./referenceRowsRenderer`: `renderQuickActionRows`, `renderUserContextRows`.
