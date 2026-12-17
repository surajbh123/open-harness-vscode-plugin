# `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`

## Purpose
Renders and incrementally updates assistant chat turn bubbles (`role === 'assistant'`) and 1-click `terminal-auth` login banners inside `#message-list`.

## Exports
- `renderAssistantTurnElement(message, state, vscode): HTMLDivElement` — builds `.hk-message-item--assistant` with a header (harness badge, optional model ID, live status pill), text body (or `Waiting for response…` placeholder while streaming), optional error box, and quick-action reference rows.
- `appendAssistantTurnTextDelta(bubbleEl, delta): void` — removes any waiting placeholder, appends coalesced text into `.hk-assistant-body`, and marks status as `Streaming…`.
- `markAssistantTurnThinking(bubbleEl): void` — updates the streaming status pill to `Thinking…` when thought deltas arrive.
- `finalizeAssistantTurnElement(bubbleEl, status, finalMessage, errorMessage, state, vscode): void` — applies terminal status (`completed`, `Stopped`, `Error`), reconciles final text, renders error callout if present, and appends any quick-action references.
- `renderHarnessAuthBanner(snapshot, state, vscode): HTMLDivElement | null` — renders `.hk-auth-banner` with 1-click login button(s) posting `{ type: 'triggerHarnessLogin', harnessId, authMethodId }` when `snapshot.connectionState === 'auth_required'`.
