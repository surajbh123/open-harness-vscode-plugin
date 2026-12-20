---
source: src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: full
status: active
stability: internal
summary: Renders and incrementally updates assistant turn bubbles with rich streaming Markdown, collapsible Reasoning accordions, plan checklists, tool cards, action footers, and 1-click harness auth banners.
keywords: [assistant-turn, streaming-dom, thought-accordion, plan-checklist, auth-banner, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - renderAssistantTurnElement
  - appendAssistantTurnTextDelta
  - appendAssistantTurnThoughtDelta
  - updateAssistantTurnUsage
  - updateAssistantTurnPlan
  - markAssistantTurnThinking
  - finalizeAssistantTurnElement
  - updateAssistantTurnHeader
  - renderHarnessAuthBanner
depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts
type_depends_on:
  - src/stateStore/messageTypes.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
  - src/ui/sidePanel/components/promptInput/config.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client/messages/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts
doc_hash: 339ef6fa8e7b
---

# `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`

## Purpose
Builds and incrementally mutates assistant chat turn bubbles (`role === 'assistant'`) — including harness/model header badges, live streaming status pills, incremental streaming Markdown bodies (`createStreamingMarkdownController`), collapsible Reasoning accordions (`createReasoningBlock`), structured plan checklists, hydrated tool call cards, error banners, quick-action reference rows, and completed response footers (`renderResponseFooter`) — as well as the 1-click `terminal-auth` sign-in banner inside `#message-list`.
- **Out of scope:** Message list orchestration and auto-scroll (`src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`), tool call card markup (`src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`), inline approval/question cards (`src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts`), and host-side terminal authentication (`src/ui/sidePanel/sidePanelProvider.ts`).

## Data Flow
`MessageListController` --> `renderAssistantTurnElement()` (initial or persisted hydration) / `appendAssistantTurnThoughtDelta()` / `appendAssistantTurnTextDelta()` / `updateAssistantTurnPlan()` / `finalizeAssistantTurnElement()` --> `.hk-message-item--assistant` DOM; `syncAuthBanner()` --> `renderHarnessAuthBanner()` --(login button click)--> `vscode.postMessage({ type: 'triggerHarnessLogin' })`

## State Machine & Lifecycle
- **Status pill states (`.hk-assistant-status`):**
  - `streaming` (`isThinking = false`): `.hk-assistant-status--streaming` with pulsing dot (`.hk-streaming-pulse`) and `'Streaming…'`.
  - `streaming` (`isThinking = true`): `.hk-assistant-status--streaming` with pulsing dot and `'Thinking…'`.
  - `cancelled`: `.hk-assistant-status--cancelled` (`'Stopped'`).
  - `interrupted`: `.hk-assistant-status--cancelled` (`'Interrupted'`).
  - `error`: `.hk-assistant-status--error` (`'Error'`).
  - `completed` / `undefined`: empty base `.hk-assistant-status` node.
- **Transitions & Guards:** `appendAssistantTurnThoughtDelta` switches the status pill to `Thinking…` only if `.hk-assistant-status--streaming` is currently active (preventing persisted thought hydration on finished turns from re-entering `streaming`). `appendAssistantTurnTextDelta` removes `.hk-assistant-placeholder` and forces status to `Streaming…`. `finalizeAssistantTurnElement` commits the terminal status, removes any leftover placeholder, reconciles `finalMessage.text`, upserts `.hk-assistant-error`, and appends quick-action rows.
- **Auth banner guard:** `renderHarnessAuthBanner` returns `null` unless `snapshot.connectionState === 'auth_required'` and `snapshot.activeHarnessId` is set.

## Public Contract & References
### Behaviour & Side Effects
- `renderAssistantTurnElement(message, state, vscode)`: Creates `.hk-message-item.hk-message-item--assistant` (`dataset.messageId = message.id`), records per-bubble turn metadata (`BubbleTurnMeta`) in `turnMetaByBubble`, resolves the harness display name from `message.harnessDisplayName` or `state.harness.availableHarnesses` (falling back to `harnessId` or `'Assistant'`), renders optional `modelId`, splits any embedded `<think>` tags from `message.text`, binds `createStreamingMarkdownController`, hydrates combined `thoughts` via `reasoning.setHydratedText(combinedThoughts, message.thinkingDurationMs)`, hydrates `planSteps`, `toolCalls` (preferring persisted `inputPreview`/`outputPreview` over raw payloads), `errorMessage`, `references`, and the completed `renderResponseFooter` (counting `.hk-tool-card, .hk-read-file-row`).
- `appendAssistantTurnTextDelta(bubbleEl, delta, state, vscode)`: Captures raw text and first-token timestamp in `turnMetaByBubble`, passes `delta` through a per-bubble `StreamingOutputNormalizer` (stripping ANSI codes and routing embedded `<think>`/`<thinking>`/`<thought>` chunks into `ReasoningBlock`), removes `.hk-assistant-placeholder`, settles any active Reasoning accordion once prose arrives, appends visible text via `StreamingMarkdownController`, and sets the status indicator to `Streaming…`.
- `appendAssistantTurnThoughtDelta(bubbleEl, delta, state, vscode)`: Records first-token timestamp and `hasThoughts` in `turnMetaByBubble`, lazily inserts a `ReasoningBlockController` above `.hk-plan-checklist` / `.hk-tool-list` / `.hk-assistant-body`, appends `delta` as streaming Markdown, and marks status as `Thinking…` when already streaming.
- `updateAssistantTurnUsage(bubbleEl, usage, state, vscode)`: Merges live or late-arriving `TurnUsageSnapshot` token/cost metrics into `turnMetaByBubble` and refreshes `.hk-response-footer` immediately if the turn is already finalized.
- `updateAssistantTurnPlan(bubbleEl, steps)`: Removes `.hk-plan-checklist` when `steps` is empty; otherwise replaces it in place (or inserts before `.hk-assistant-body`) with normalized status rows (`✓` for `completed`/`done`, `▸` for `in_progress`, `○` otherwise).
- `markAssistantTurnThinking(bubbleEl)`: Sets `.hk-assistant-status` directly to `streaming` + `Thinking…`.
- `finalizeAssistantTurnElement(bubbleEl, status, finalMessage, errorMessage, state, vscode)`: Flushes any buffered `StreamingOutputNormalizer` text/thought tail, applies terminal status, settles any active Reasoning accordion (hydrating embedded thoughts if needed), strips `.hk-assistant-placeholder`, finalizes `StreamingMarkdownController` against stripped visible text, creates or updates `.hk-assistant-error`, deduplicates `.hk-message-ref-rows--action` quick-action rows, reconciles final raw text/usage/timing metadata into `turnMetaByBubble`, and upserts `.hk-response-footer` (Copy, Download `.txt`, Open Raw, and expandable telemetry details) on every finished assistant turn.
- `renderHarnessAuthBanner(snapshot, state, vscode)`: Builds `.hk-auth-banner` (`dataset.authBanner = 'true'`) listing buttons for `snapshot.authMethods` (or a default `terminal-login` button) that post `triggerHarnessLogin`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `renderAssistantTurnElement` | `(message: UserMessage, state: ComposerState, vscode: VsCodeWebviewApi) -> HTMLDivElement` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`buildMessageElement()`) |
| `appendAssistantTurnTextDelta` | `(bubbleEl: HTMLElement, delta: string, state: ComposerState, vscode: VsCodeWebviewApi) -> void` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`appendAssistantTextDelta()`) |
| `appendAssistantTurnThoughtDelta` | `(bubbleEl: HTMLElement, delta: string, state: ComposerState, vscode: VsCodeWebviewApi) -> void` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`appendAssistantThoughtDelta()`) |
| `updateAssistantTurnUsage` | `(bubbleEl: HTMLElement, usage: TurnUsageSnapshot, state: ComposerState, vscode: VsCodeWebviewApi) -> void` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`updateTurnUsage()`) |
| `updateAssistantTurnPlan` | `(bubbleEl: HTMLElement, steps: ...) -> void` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`updateTurnPlan()`) |
| `markAssistantTurnThinking` | `(bubbleEl: HTMLElement) -> void` | _entry point / internal_ |
| `finalizeAssistantTurnElement` | `(bubbleEl, status, finalMessage, errorMessage, state, vscode) -> void` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`completeAssistantTurn()`) |
| `updateAssistantTurnHeader` | `(bubbleEl: HTMLElement, message: UserMessage, state: ComposerState) -> void` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`updateMessage()`) |
| `renderHarnessAuthBanner` | `(snapshot: HarnessStateSnapshot, state: ComposerState, vscode: VsCodeWebviewApi) -> HTMLDivElement \| null` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`syncAuthBanner()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/index.ts` — `createReasoningBlock`, `createStreamingMarkdownController`, `createStreamingOutputNormalizer`, `ReasoningBlockController`, `renderResponseFooter`, `splitEmbeddedThoughts`, `StreamingMarkdownController`, `StreamingOutputNormalizer`
  - `src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts` — `renderQuickActionRows`
  - `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` — `upsertToolCallCard`
- **Internal type-only dependencies:**
  - `src/stateStore/messageTypes.ts` — `ChatMessageStatus`, `MessageUsageRecord`, `UserMessage`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`, `VsCodeWebviewApi`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `HarnessStateSnapshot`, `TurnUsageSnapshot`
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
- High-frequency text and reasoning deltas flow into per-bubble `WeakMap`-tracked `StreamingMarkdownController` / `ReasoningBlockController` instances that batch updates onto `requestAnimationFrame` and freeze completed top-level Markdown blocks in place.
- Plan updates rebuild only `.hk-plan-checklist` and swap it cleanly via `replaceWith()`.

## Design Decisions (Why)
- **Incremental pure-DOM Markdown rendering:** Delegating body and reasoning rendering to `harnessOutput/client` transforms raw Markdown, fenced code blocks, tables, callouts, and `file:///` links into rich interactive VS Code UI with zero `innerHTML` on model output and minimal per-delta DOM churn.
- **Insert-before-body layout ordering:** Reasoning blocks, plan checklists, and tool lists are inserted before `.hk-assistant-body` so execution artifacts visually lead into the final response regardless of arrival order.

## Invariants & Gotchas
- **Runtime boundary:** Runs inside the browser webview bundle; never import `vscode`.
- **Placeholder removal before streaming:** `appendAssistantTurnTextDelta` and `finalizeAssistantTurnElement` remove `.hk-assistant-placeholder` before flushing Markdown blocks so `'Waiting for response…'` never persists alongside streamed content.
- **Quick-action deduplication:** `finalizeAssistantTurnElement` checks `.hk-message-ref-rows--action` so repeated finalization calls never append duplicate quick-action rows.
- **Plan step CSS class normalization:** Step status classes use `step.status.toLowerCase()` verbatim (`.hk-plan-step--${normalizedStatus}`), matching `completed`, `done`, `in_progress`, and pending styles in `agentTurn.css`.

## Change Coupling
- **Code siblings:** `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`, `referenceRowsRenderer.ts`, and `toolCallCardRenderer.ts`; `UserMessage` / `ChatMessageStatus` in `src/stateStore/messageTypes.ts`; `HarnessStateSnapshot` and `triggerHarnessLogin` in `src/ui/sidePanel/components/promptInput/config.ts`.
- **Companion assets:** `.hk-message-item--assistant`, `.hk-assistant-*`, `.hk-streaming-pulse`, `.hk-thought-*`, `.hk-plan-*`, and `.hk-auth-banner*` classes in `src/ui/sidePanel/components/promptInput/styles/agentTurn.css`; `alert` and `terminal` icon keys in `src/ui/sidePanel/components/promptInput/icons.ts`.
