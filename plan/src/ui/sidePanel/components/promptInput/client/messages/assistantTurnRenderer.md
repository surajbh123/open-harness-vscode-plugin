# `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`

## Purpose
Renders and incrementally updates assistant chat turn bubbles (`role === 'assistant'`) — including collapsible thinking accordions, structured plan checklists, persisted tool/diff cards, live streaming text bodies, error boxes, and 1-click `terminal-auth` login banners inside `#message-list`.

## Exports
- `renderAssistantTurnElement(message, state, vscode): HTMLDivElement` — builds `.hk-message-item--assistant` and hydrates any persisted `thoughts`, `planSteps`, `toolCalls`, `errorMessage`, and `references`.
- `appendAssistantTurnTextDelta(bubbleEl, delta): void` — appends coalesced text into `.hk-assistant-body` and marks status as `Streaming…`.
- `appendAssistantTurnThoughtDelta(bubbleEl, delta): void` — creates/appends reasoning deltas into `.hk-thought-accordion` (`<details>`) and marks streaming status as `Thinking…`.
- `updateAssistantTurnPlan(bubbleEl, steps): void` — renders or replaces `.hk-plan-checklist` with step status markers (`✓`, `▸`, `○`).
- `markAssistantTurnThinking(bubbleEl): void` — updates the streaming status pill to `Thinking…`.
- `finalizeAssistantTurnElement(bubbleEl, status, finalMessage, errorMessage, state, vscode): void` — applies terminal status, final text, error box, and quick-action references.
- `renderHarnessAuthBanner(snapshot, state, vscode): HTMLDivElement | null` — renders `.hk-auth-banner` when `connectionState === 'auth_required'`.
