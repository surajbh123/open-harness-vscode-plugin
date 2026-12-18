---
source: src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: full
status: active
stability: internal
summary: Renders and incrementally updates assistant turn bubbles (header, streaming text, reasoning accordion, plan checklist, tool cards, errors, quick refs) and 1-click harness auth banners.
keywords: [assistant-turn, streaming-dom, thought-accordion, plan-checklist, auth-banner, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - renderAssistantTurnElement
  - appendAssistantTurnTextDelta
  - appendAssistantTurnThoughtDelta
  - updateAssistantTurnPlan
  - markAssistantTurnThinking
  - finalizeAssistantTurnElement
  - renderHarnessAuthBanner
depends_on:
  - src/stateStore/messageStore.ts
  - src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
  - src/ui/sidePanel/components/promptInput/config.ts
used_by:
  - src/ui/sidePanel/components/promptInput/client/messages/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts
doc_hash: 348b1e48bc8b
---

# `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`

## Purpose
Builds and incrementally mutates assistant chat turn bubbles (`role === 'assistant'`) — including harness/model header badges, live streaming status pills, collapsible reasoning accordions, structured plan checklists, hydrated tool call cards, error banners, and quick-action reference rows — as well as the 1-click `terminal-auth` sign-in banner inside `#message-list`.
- **Out of scope:** Message list orchestration and auto-scroll (`src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`), tool call card markup (`src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`), inline approval/question cards (`src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts`), and host-side terminal authentication (`src/ui/sidePanel/sidePanelProvider.ts`).

## Data Flow
`MessageListController` --> `renderAssistantTurnElement()` (initial or persisted hydration) / `appendAssistantTurnThoughtDelta()` / `appendAssistantTurnTextDelta()` / `updateAssistantTurnPlan()` / `finalizeAssistantTurnElement()` --> `.hk-message-item--assistant` DOM; `syncAuthBanner()` --> `renderHarnessAuthBanner()` --(login button click)--> `vscode.postMessage({ type: 'triggerHarnessLogin' })`

## State Machine & Lifecycle
- **Status pill states (`.hk-assistant-status`):**
  - `streaming` (`isThinking = false`): `.hk-assistant-status--streaming` with pulsing dot (`.hk-streaming-pulse`) and `'Streaming…'`.
  - `streaming` (`isThinking = true`): `.hk-assistant-status--streaming` with pulsing dot and `'Thinking…'`.
  - `cancelled`: `.hk-assistant-status--cancelled` (`'Stopped'`).
  - `error`: `.hk-assistant-status--error` (`'Error'`).
  - `completed` / `undefined`: empty base `.hk-assistant-status` node.
- **Transitions & Guards:** `appendAssistantTurnThoughtDelta` switches the status pill to `Thinking…` only if `.hk-assistant-status--streaming` is currently active (preventing persisted thought hydration on finished turns from re-entering `streaming`). `appendAssistantTurnTextDelta` removes `.hk-assistant-placeholder` and forces status to `Streaming…`. `finalizeAssistantTurnElement` commits the terminal status, removes any leftover placeholder, reconciles `finalMessage.text`, upserts `.hk-assistant-error`, and appends quick-action rows.
- **Auth banner guard:** `renderHarnessAuthBanner` returns `null` unless `snapshot.connectionState === 'auth_required'` and `snapshot.activeHarnessId` is set.

## Public Contract & References
### Behaviour & Side Effects
- `renderAssistantTurnElement(message, state, vscode)`: Creates `.hk-message-item.hk-message-item--assistant` (`dataset.messageId = message.id`), resolves the harness display name from `state.harness.availableHarnesses` (falling back to `harnessId` or `'Assistant'`), renders optional `modelId`, body (or `'Waiting for response…'` placeholder when streaming with empty text), and hydrates any persisted `thoughts`, `planSteps`, `toolCalls` (mapping `diff` presence to `ToolCallViewModel` for `upsertToolCallCard`), `errorMessage`, and `references`.
- `appendAssistantTurnTextDelta(bubbleEl, delta)`: Removes `.hk-assistant-placeholder`, concatenates `delta` onto `.hk-assistant-body.textContent`, and sets the status indicator to `Streaming…`.
- `appendAssistantTurnThoughtDelta(bubbleEl, delta)`: Lazily inserts a collapsed `<details class="hk-thought-accordion">` before `.hk-assistant-body`, appends `delta` to `.hk-thought-body.textContent`, and marks status as `Thinking…` when already streaming.
- `updateAssistantTurnPlan(bubbleEl, steps)`: Removes `.hk-plan-checklist` when `steps` is empty; otherwise replaces it in place (or inserts before `.hk-assistant-body`) with normalized status rows (`✓` for `completed`/`done`, `▸` for `in_progress`, `○` otherwise).
- `markAssistantTurnThinking(bubbleEl)`: Sets `.hk-assistant-status` directly to `streaming` + `Thinking…`.
- `finalizeAssistantTurnElement(bubbleEl, status, finalMessage, errorMessage, state, vscode)`: Applies terminal status, strips `.hk-assistant-placeholder`, overwrites `.hk-assistant-body.textContent` if `finalMessage.text` is non-empty, creates or updates `.hk-assistant-error` using `errorMessage ?? finalMessage?.errorMessage`, and appends quick-action reference rows when `finalMessage.references` is non-empty.
- `renderHarnessAuthBanner(snapshot, state, vscode)`: Builds `.hk-auth-banner` (`dataset.authBanner = 'true'`) listing buttons for `snapshot.authMethods` (or a default `terminal-login` button) that post `triggerHarnessLogin`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `renderAssistantTurnElement` | `(message: UserMessage, state: ComposerState, vscode: VsCodeWebviewApi) -> HTMLDivElement` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`appendMessage()`) |
| `appendAssistantTurnTextDelta` | `(bubbleEl: HTMLElement, delta: string) -> void` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`appendAssistantTextDelta()`) |
| `appendAssistantTurnThoughtDelta` | `(bubbleEl: HTMLElement, delta: string) -> void` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`appendAssistantThoughtDelta()`) |
| `updateAssistantTurnPlan` | `(bubbleEl: HTMLElement, steps: ...) -> void` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`updateTurnPlan()`) |
| `markAssistantTurnThinking` | `(bubbleEl: HTMLElement) -> void` | _entry point / internal_ |
| `finalizeAssistantTurnElement` | `(6 params) -> void` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`completeAssistantTurn()`) |
| `renderHarnessAuthBanner` | `(snapshot: HarnessStateSnapshot, state: ComposerState, vscode: VsCodeWebviewApi) -> HTMLDivElement \| null` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`syncAuthBanner()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal dependencies:**
  - `src/stateStore/messageStore.ts` — `ChatMessageStatus`, `UserMessage`
  - `src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts` — `renderQuickActionRows`
  - `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` — `upsertToolCallCard`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`, `VsCodeWebviewApi`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `HarnessStateSnapshot`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Reads `state.harness.availableHarnesses` and `state.icons`; mutates only the passed `bubbleEl` DOM subtree.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `triggerHarnessLogin` | `{ harnessId, authMethodId }` | `.hk-auth-login-btn` click handler in `renderHarnessAuthBanner()` |

## Security
- **Untrusted input:** All streamed assistant text, reasoning deltas, plan step titles, harness/model names, error strings, and auth method labels are written exclusively via `textContent` (preventing HTML/script injection from model or CLI output).
- **Webview hardening:** `insertAdjacentHTML('beforeend', ...)` is used solely for static pre-bootstrapped SVG icons (`state.icons.alert`, `state.icons.terminal`).

## Performance & Async Behaviour
- High-frequency text and reasoning deltas append directly to `.hk-assistant-body.textContent` and `.hk-thought-body.textContent` without recreating sibling DOM nodes or collapsing user-toggled `<details>` state.
- Plan updates rebuild only `.hk-plan-checklist` and swap it cleanly via `replaceWith()`.

## Design Decisions (Why)
- **Plain `textContent` streaming body:** Writing assistant text via `textContent` (with CSS `white-space: pre-wrap`) keeps incremental delta streaming O(1)-DOM-node and eliminates XSS risk from untrusted model output without a runtime HTML sanitizer.
- **Insert-before-body layout ordering:** Thought accordions, plan checklists, and tool lists are each inserted before `.hk-assistant-body` so execution artifacts visually lead into the final response regardless of arrival order.

## Invariants & Gotchas
- **Runtime boundary:** Runs inside the browser webview bundle; never import `vscode`.
- **Placeholder removal before concatenation:** `appendAssistantTurnTextDelta` must remove `.hk-assistant-placeholder` before reading `body.textContent`, otherwise `'Waiting for response…'` would be prepended to the streamed response.
- **Quick-action deduplication selector mismatch:** `finalizeAssistantTurnElement` guards against duplicate reference rows with `bubbleEl.querySelector('.hk-message-quick-refs')`, whereas `renderQuickActionRows` creates `.hk-message-ref-rows.hk-message-ref-rows--action`. Calling `finalizeAssistantTurnElement` more than once on a bubble with `finalMessage.references` will append duplicate quick-action rows.
- **Plan step CSS class normalization:** Step status classes use `step.status.toLowerCase()` verbatim (`.hk-plan-step--${normalizedStatus}`), matching `completed`, `done`, `in_progress`, and pending styles in `agentTurn.css`.

## Change Coupling
- **Code siblings:** `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`, `referenceRowsRenderer.ts`, and `toolCallCardRenderer.ts`; `UserMessage` / `ChatMessageStatus` in `src/stateStore/messageStore.ts`; `HarnessStateSnapshot` and `triggerHarnessLogin` in `src/ui/sidePanel/components/promptInput/config.ts`.
- **Companion assets:** `.hk-message-item--assistant`, `.hk-assistant-*`, `.hk-streaming-pulse`, `.hk-thought-*`, `.hk-plan-*`, and `.hk-auth-banner*` classes in `src/ui/sidePanel/components/promptInput/styles/agentTurn.css`; `alert` and `terminal` icon keys in `src/ui/sidePanel/components/promptInput/icons.ts`.
