---
source: src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: full
status: active
stability: internal
summary: Orchestrates #message-list DOM rendering, deduplication, streaming assistant turn updates, approval and question cards, auth banners, empty state, and smart sticky auto-scroll.
keywords: [message-list, chat-controller, streaming, assistant-turn, auth-banner, auto-scroll, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - MessageListController
  - createMessageListController
depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts
type_depends_on:
  - src/stateStore/messageTypes.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
  - src/ui/sidePanel/components/promptInput/config.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client.ts
  - src/ui/sidePanel/components/promptInput/client/messages/index.ts
doc_hash: 6e973844389c
---

# `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`

## Purpose
Owns all `#message-list` DOM lifecycle operations in the side-panel webview — rendering user and assistant bubbles, deduplicating messages and inline cards, routing live streaming turn deltas/plans/tool calls/approvals/questions to specialized renderers, pinning the 1-click harness auth banner, toggling `#empty-state`, and auto-scrolling.
- **Out of scope:** Webview `window` message event routing (`src/ui/sidePanel/components/promptInput/client.ts`), low-level assistant bubble DOM structure (`src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`), tool card markup (`src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`), approval/question card markup (`src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts`), and message persistence (`src/stateStore/messageStore.ts`).

## Data Flow
`client.ts (ExtensionToWebviewMessage)` --> `MessageListController` --> (`inlineRefsRenderer` | `referenceRowsRenderer` | `assistantTurnRenderer` | `toolCallCardRenderer` | `approvalCardRenderer`) --> `#message-list` DOM + `scrollToBottom()` --(user clicks)--> `vscode.postMessage` (`openSelection` | `openContextItem` | `openDiffPreview` | `resolveToolApproval` | `resolveAgentQuestion` | `triggerHarnessLogin`)

## State Machine & Lifecycle
- **List states:** `empty` (`#empty-state` visible) -> `populated` (`#empty-state` hidden as soon as any message bubble or `.hk-auth-banner` is appended) -> `resynced` (`syncMessages` removes all `.hk-message-item` nodes and restores `#empty-state` if the list is empty).
- **Streaming turn lifecycle:** `handleTurnStarted()` (inserts `.hk-message-item--assistant` with `status: 'streaming'`) -> `appendAssistantThoughtDelta()` / `appendAssistantTextDelta()` / `updateTurnPlan()` / `updateToolCall()` / `showToolApproval()` / `showAgentQuestion()` -> `completeAssistantTurn()` (`completed` | `cancelled` | `error`).
- **Guards:** `appendMessage` ignores duplicate `message.id` bubbles; `showToolApproval` and `showAgentQuestion` ignore duplicate `request.requestId` cards; `completeAssistantTurn` falls back to `appendMessage(finalMessage)` if the streaming bubble was never created.

## Public Contract & References
### Behaviour & Side Effects
- `createMessageListController(state, messageListEl, emptyState, vscode)`: Returns a `MessageListController` bound to `#message-list` and `#empty-state`.
- `appendMessage(message)`: Hides `emptyState`, deduplicates by `dataset.messageId`, builds the DOM node via `buildMessageElement()` (rendering assistant bubbles via `renderAssistantTurnElement`, compact `role === 'system'` dividers via `.hk-message-item--system`, or user bubbles with inline refs, context rows, and a `.hk-user-message-footer` containing `renderResponseExportActions` with `contentKind: 'prompt'` backed by a `WeakMap` of `sentPrompt` snapshots updated on `updateMessage`), inserts before `.hk-auth-banner` (or `.hk-scroll-bottom-btn`), and force-scrolls for user messages.
- `syncMessages(messages)`: Removes only `.hk-message-item` nodes (preserving `.hk-auth-banner` and `.hk-scroll-bottom-btn`), reveals `emptyState` only when empty AND no `.hk-auth-banner` is mounted, otherwise builds all bubbles into a single `DocumentFragment` for one-pass DOM insertion and calls `scrollToBottom(true)` once.
- `handleTurnStarted(messageId, turnId, harnessId, placeholder?)`: Creates a streaming assistant placeholder `UserMessage` if `placeholder` is omitted, appends it via `appendMessage`, and force-scrolls to the new turn.
- `appendAssistantTextDelta` / `appendAssistantThoughtDelta`: Locate the bubble by `dataset.messageId` (no-op if missing), forward `state` and `vscode` to `assistantTurnRenderer`, and schedule a post-frame `requestAnimationFrame` scroll sync when pinned to bottom.
- `updateTurnPlan` / `updateToolCall` / `updateTurnUsage`: Locate the bubble by `dataset.messageId`, delegate in-place DOM or footer telemetry updates, and respect sticky scroll pin state.
- `showToolApproval` / `showAgentQuestion`: Targets the matching assistant bubble or falls back to `messageListEl`, deduplicates via `CSS.escape(request.requestId)`, appends the card, and auto-scrolls.
- `completeAssistantTurn(messageId, status, finalMessage?, errorMessage?)`: Finalizes the existing bubble in place via `finalizeAssistantTurnElement` (or appends `finalMessage` if no bubble exists) and auto-scrolls.
- `syncAuthBanner(snapshot)`: Replaces any existing `.hk-auth-banner` using `renderHarnessAuthBanner`; when shown, hides `emptyState`, appends the banner at the bottom of `#message-list`, and auto-scrolls.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `MessageListController` | interface | _local / re-exported_ |
| `createMessageListController` | `(state, messageListEl, emptyState, vscode) -> MessageListController` | `src/ui/sidePanel/components/promptInput/client.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `formatLineRange`, `getFileBaseName`
  - `src/ui/sidePanel/components/harnessOutput/client/index.ts` — `formatShortTime`, `renderResponseExportActions`
  - `src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts` — `renderAgentQuestionCard`, `renderToolApprovalCard`
  - `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` — `appendAssistantTurnTextDelta`, `appendAssistantTurnThoughtDelta`, `finalizeAssistantTurnElement`, `renderAssistantTurnElement`, `renderHarnessAuthBanner`, `updateAssistantTurnHeader`, `updateAssistantTurnPlan`, `updateAssistantTurnUsage`
  - `src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts` — `renderMessageTextWithInlineRefs`
  - `src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts` — `renderQuickActionRows`, `renderUserContextRows`
  - `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` — `upsertToolCallCard`
- **Internal type-only dependencies:**
  - `src/stateStore/messageTypes.ts` — `ChatMessageStatus`, `UserMessage`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`, `VsCodeWebviewApi`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `AgentQuestionViewModel`, `HarnessStateSnapshot`, `ToolApprovalViewModel`, `ToolCallViewModel`, `TurnUsageSnapshot`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Reads `state.icons` and `state.harness` (via delegated renderers); maintains rendered state exclusively in the `#message-list` DOM (`dataset.messageId`, `data-approval-request-id`, `data-question-request-id`).

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `openSelection` | `{ fileName, startLine, endLine }` | Legacy `.hk-message-chip` click handler in `appendMessage()` |

*(Delegated child renderers additionally emit `openContextItem`, `openDiffPreview`, `resolveToolApproval`, `resolveAgentQuestion`, and `triggerHarnessLogin`.)*

## Security
- **Untrusted input:** Legacy selection chip labels and tooltips are set with `textContent` and `.title` (no `innerHTML`).
- **Webview hardening:** `findMessageElement` avoids selector interpolation by iterating `.hk-message-item` elements and comparing `node.dataset.messageId === messageId`; approval and question deduplication queries escape `request.requestId` with `CSS.escape(...)`.

## Performance & Async Behaviour
- Streaming deltas (`appendAssistantTextDelta`, `appendAssistantThoughtDelta`, `updateTurnPlan`, `updateToolCall`) mutate the existing message bubble in place instead of re-rendering `#message-list`.
- Smart sticky auto-scroll tracks a passive `scroll` listener (`AUTO_SCROLL_THRESHOLD_PX = 48`): when pinned near the bottom, streaming deltas schedule a post-frame `requestAnimationFrame` scroll sync; when the user scrolls up to read or select text, auto-scroll pauses and reveals the sticky `.hk-scroll-bottom-btn` (`↓ Jump to bottom`).

## Design Decisions (Why)
- **Bottom-pinned auth banner:** `appendMessage` inserts bubbles before `.hk-auth-banner` rather than unconditionally appending, keeping sign-in prompts visible below conversation history without being buried by rehydrated messages.
- **Bubble-or-list fallback for interactive cards:** `showToolApproval` and `showAgentQuestion` fall back to appending directly into `messageListEl` if `findMessageElement(messageId)` returns `null`, ensuring a blocking approval or question prompt is never silently dropped if it arrives before `turnStarted`.

## Invariants & Gotchas
- **Runtime boundary:** Runs inside the browser webview bundle; never import `vscode`.
- **`syncMessages` preserves `.hk-auth-banner`:** `syncMessages` removes only `.hk-message-item` nodes. If `messages` is empty while an auth banner is already mounted, `syncMessages` resets `emptyState.style.display = ''` — callers syncing both messages and harness state should call `syncAuthBanner` after `syncMessages` so `#empty-state` stays hidden when the banner is shown.
- **Legacy chip exclusivity:** `.hk-message-chips` renders only when `attachedContext` is missing/empty and `attachedSelections` is non-empty, preventing duplicate context chips on modern messages.
- **First-write wins on `message.id`:** Because `appendMessage` returns early if a bubble with `message.id` already exists, a subsequent `messageAdded` event with the same ID as a `turnStarted` bubble is safely ignored.

## Change Coupling
- **Code siblings:** Inbound message router in `src/ui/sidePanel/components/promptInput/client.ts`; `UserMessage` / `ChatMessageStatus` in `src/stateStore/messageTypes.ts`; `ExtensionToWebviewMessage` and view models in `src/ui/sidePanel/components/promptInput/config.ts`; all sibling renderers in `src/ui/sidePanel/components/promptInput/client/messages/*`.
- **Companion assets:** `.hk-message-item*`, `.hk-message-prompt*`, `.hk-message-text`, `.hk-message-chips`, `.hk-message-chip`, `.hk-user-context-*`, and `.hk-auth-banner` selectors in `src/ui/sidePanel/components/promptInput/styles/layout.css`, `styles/messageRefs.css`, and `styles/agentTurn.css`.
