---
source: src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Renders inline cooperative tool-approval cards and multi-choice ask_user question cards that dispatch user decisions back to the extension host.
keywords: [tool-approval, agent-question, cooperative-gate, webview-ui, resolve-approval, message-list]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - renderToolApprovalCard
  - renderAgentQuestionCard
depends_on: []
type_depends_on:
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
  - src/ui/sidePanel/components/promptInput/config.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client/messages/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts
doc_hash: dee20d87eb18
---

# `src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts`

## Purpose
Renders inline cooperative tool-approval cards (`Allow Once`, `Allow for Session`, `Deny`, `Cancel Turn`) and structured multi-choice `ask_user` question cards inside `#message-list`, capturing user consent or answers and posting resolution messages to the extension host.
- **Out of scope:** Request deduplication and mounting into `#message-list` (`src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`), tool execution status cards (`src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`), and host-side approval/question promise resolution (`src/ui/sidePanel/sidePanelProvider.ts` / harness manager).

## State Machine & Lifecycle
- **Tool approval card:** `pending` (warning-styled `.hk-approval-card` with decision buttons) --(button click)--> `resolved` (dispatches `resolveToolApproval`, clears `.hk-approval-actions`, renders `Resolved: <label>`, adds `.is-resolved`).
- **Agent question card:** `pending` (`.hk-question-card` tracking per-question choices in a local `Map<string, Set<string>>` supporting single-select or `multiSelect`) --(`Submit Answer` click)--> `resolved` (dispatches `resolveAgentQuestion`, clears footer, renders `Answer submitted`, adds `.is-resolved`).
- **Transitions & Guards:** Resolution replaces the action buttons / submit footer immediately so each approval or question request can be submitted at most once.

## Public Contract & References
### Behaviour & Side Effects
- `renderToolApprovalCard(request, state, vscode)`: Builds `.hk-approval-card` (`dataset.approvalRequestId = request.requestId`) with shield icon, title, optional `<pre class="hk-approval-details">` block (e.g., command or file edit summary), and decision buttons (falling back to the 4 default options when `request.options` is empty; applying `--primary` to allow decisions and `--danger` to deny/cancel decisions). Clicking a decision posts `resolveToolApproval` and transitions the card to `.is-resolved`.
- `renderAgentQuestionCard(request, state, vscode)`: Builds `.hk-question-card` (`dataset.questionRequestId = request.requestId`) with alert icon, `'Agent needs your input'` header, per-question `.hk-question-block` option buttons (with `opt.description` tooltips and single- vs multi-select `.is-selected` toggling), and a `Submit Answer` button that serializes `answers: Record<string, string[]>` into `resolveAgentQuestion` and marks the card `.is-resolved`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `renderToolApprovalCard` | `(request: ToolApprovalViewModel, state: ComposerState, vscode: VsCodeWebviewApi) -> HTMLDivElement` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`showToolApproval()`) |
| `renderAgentQuestionCard` | `(request: AgentQuestionViewModel, state: ComposerState, vscode: VsCodeWebviewApi) -> HTMLDivElement` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`showAgentQuestion()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`, `VsCodeWebviewApi`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `AgentQuestionViewModel`, `ToolApprovalViewModel`
<!-- AUTO:DEPS:END -->

- **Workspace Trust & Approvals:** Implements the user-facing interactive gate for harness tool execution approvals (`allow_once`, `allow_session`, `deny`, `cancel_turn`) and structured `ask_user` prompts.
- **State & Storage:** Ephemeral in-closure `Map<string, Set<string>>` per question card; resolved state is reflected via `.is-resolved` in the DOM.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `resolveToolApproval` | `{ requestId, decision }` | `.hk-approval-btn` click handler in `renderToolApprovalCard()` |
| `webview -> host` | `resolveAgentQuestion` | `{ requestId, answers }` | `Submit Answer` click handler in `renderAgentQuestionCard()` |

## Security
- **Untrusted input:** Approval titles, command/patch `details`, option labels, question prompts, and option descriptions come from external agent harnesses and are written strictly via `textContent` and `.title` attributes (XSS-safe).
- **Webview hardening:** `insertAdjacentHTML('beforeend', ...)` is restricted to trusted pre-bootstrapped SVG icons (`state.icons.shield`, `state.icons.alert`).
- **Single-shot consent:** Removing decision buttons immediately upon click prevents accidental duplicate `resolveToolApproval` submissions.

## Invariants & Gotchas
- **Runtime boundary:** Runs inside the browser webview bundle; never import `vscode`.
- **No inline input modification UI:** Although `ToolApprovalViewModel` includes `canModifyInput` and the `resolveToolApproval` message type supports optional `feedback` and `updatedInput`, this renderer currently dispatches only `{ type: 'resolveToolApproval', requestId, decision }`.
- **Post-submit option buttons remain interactive:** After `Submit Answer` removes the footer button and marks `.hk-question-card.is-resolved`, individual `.hk-question-opt-btn` buttons are not disabled; clicking them only toggles local CSS/Map state with no further host messages.
- **Empty answer arrays allowed:** `renderAgentQuestionCard` initializes an empty `Set` for each `question.id` and permits submitting without selecting an option, sending `[]` for unanswered questions.
- **Deduplication belongs to caller:** Preventing duplicate cards for the same `requestId` is handled by `messageListController.ts` using `data-approval-request-id` / `data-question-request-id`.

## Change Coupling
- **Code siblings:** `ToolApprovalViewModel`, `AgentQuestionViewModel`, `resolveToolApproval`, and `resolveAgentQuestion` in `src/ui/sidePanel/components/promptInput/config.ts`; caller in `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`.
- **Companion assets:** `.hk-approval-*`, `.hk-question-*`, `.is-resolved`, and `.is-selected` classes in `src/ui/sidePanel/components/promptInput/styles/agentTurn.css`; `shield` and `alert` icon keys in `src/ui/sidePanel/components/promptInput/icons.ts`.
