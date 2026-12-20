---
source: src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Renders and upserts live tool call execution cards inside assistant bubbles with status badges, clickable file locations, collapsible output/input drawers, and native VS Code diff preview triggers.
keywords: [tool-call-card, diff-preview, file-locations, assistant-turn, streaming-dom, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - renderToolCallCard
  - upsertToolCallCard
depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
  - src/ui/sidePanel/components/promptInput/config.ts
used_by_count: 3
used_by:
  - src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts
doc_hash: e0f625f8edda
---

# `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`

## Purpose
Renders and updates live tool execution cards inside assistant turn bubbles, consolidating consecutive `read` tool calls into a shared **Read Files** group (`createReadFilesGroup`) and consecutive `command` tool calls into a collapsible **Commands** accordion (`createCommandGroup`), while rendering other tool kinds as standalone cards with kind badges, titles, live status pills, clickable workspace file locations, collapsible output/input drawers, and 1-click `View Diff` triggers.
- **Out of scope:** Read Files group rendering and deduplication (`src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts`), assistant bubble layout and streaming text (`src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`), cooperative tool-approval cards (`src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts`), and host-side diff document opening (`src/ui/sidePanel/sidePanelProvider.ts` / diff preview service).

## State Machine & Lifecycle
- **Card status states:** `pending` (`Pending`) -> `running` (`Running…`) -> `completed` (`Done`) | `failed` (`Failed`).
- **Read grouping & upsert transition:** Consecutive `isGroupableReadToolCall()` calls (`kind === 'read'` without diffs) merge into the trailing `.hk-read-group` controller (tracked via `WeakMap`) or update their owning group in place; non-read tool calls build a fresh `.hk-tool-card` and replace any matching `[data-tool-call-id]` node via `replaceWith()`, atomically updating status, diff availability, locations, and event listeners.

## Public Contract & References
### Behaviour & Side Effects
- `renderToolCallCard(toolCall, state, vscode)`: Builds `.hk-tool-card.hk-tool-card--${toolCall.status}` (`dataset.toolCallId = toolCall.toolCallId`) with kind badge, truncated title + full tooltip, optional `View Diff` button (when `toolCall.hasDiff` is true, posting `openDiffPreview`), formatted status label, optional clickable `.hk-tool-loc-pill` buttons (posting `openContextItem`), and an optional collapsible `.hk-tool-output` drawer displaying ANSI-stripped `inputPreview` / `outputPreview` with a 1-click Copy button.
- `upsertToolCallCard(bubbleEl, toolCall, state, vscode)`: Lazily creates `.hk-tool-list` inside `bubbleEl` (inserted before `.hk-assistant-body` when present). Routes groupable `read` tool calls into their owning or trailing `ReadFilesGroupController` and groupable `command` tool calls into their owning or trailing `CommandGroupController` (promoting/reclassifying standalone cards as needed), and for other tool kinds either replaces the existing `.hk-tool-card[data-tool-call-id]` card in place (preserving any open `.hk-tool-output` drawer state) or appends a new standalone card.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `renderToolCallCard` | `(toolCall: ToolCallViewModel, state: ComposerState, vscode: VsCodeWebviewApi) -> HTMLDivElement` | _entry point / internal_ |
| `upsertToolCallCard` | `(bubbleEl, toolCall, state, vscode) -> void` | `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` (`renderAssistantTurnElement()`); `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`updateToolCall()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `getFileBaseName`
  - `src/ui/sidePanel/components/harnessOutput/client/index.ts` — `CommandGroupController`, `copyTextToClipboard`, `createCommandGroup`, `createReadFilesGroup`, `isGroupableCommandToolCall`, `isGroupableReadToolCall`, `ReadFilesGroupController`, `stripAnsiCodes`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`, `VsCodeWebviewApi`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `ToolCallViewModel`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Reads `state.icons.diff`; maintains card identity via `dataset.toolCallId` on `.hk-tool-card` DOM elements.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `openDiffPreview` | `{ toolCallId }` | `.hk-tool-diff-btn` click handler in `renderToolCallCard()` |
| `webview -> host` | `openContextItem` | `{ kind: 'file' \| 'lines', path, startLine?, endLine? }` | `.hk-tool-loc-pill` click handler in `renderToolCallCard()` |

## Security
- **Untrusted input:** Tool kind, title, `diffFilePath`, and `locations` paths/lines originate from external agent harnesses and are rendered strictly via `textContent` and `.title` attributes.
- **Webview hardening:** `upsertToolCallCard` escapes `toolCall.toolCallId` with `CSS.escape(...)` before querying `[data-tool-call-id="..."]`; `insertAdjacentHTML('beforeend', state.icons.diff)` only injects the static pre-bootstrapped diff SVG icon.

## Invariants & Gotchas
- **Runtime boundary:** Runs inside the browser webview bundle; never import `vscode`.
- **Full card replacement on update:** `upsertToolCallCard` replaces the whole `.hk-tool-card` element rather than patching individual children, preventing stale click closures when `hasDiff` or `locations` arrive in a later update.
- **Line number truthiness:** Location pills check `loc.line ? ...`; `undefined` or `0` emits `kind: 'file'` without line numbers, while positive 1-based line numbers emit `kind: 'lines'` with `startLine === endLine === loc.line`.
- **Container placement:** `.hk-tool-list` is inserted before `.hk-assistant-body` when `.hk-assistant-body` exists so tool cards appear above the final assistant reply.

## Change Coupling
- **Code siblings:** `ToolCallViewModel`, `openDiffPreview`, and `openContextItem` in `src/ui/sidePanel/components/promptInput/config.ts`; callers in `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` and `assistantTurnRenderer.ts`; `getFileBaseName` in `src/stateStore/context/contextTypes.ts`.
- **Companion assets:** `.hk-tool-list`, `.hk-tool-card*`, `.hk-tool-kind-badge`, `.hk-tool-title`, `.hk-tool-diff-btn`, `.hk-tool-status*`, `.hk-tool-locations`, and `.hk-tool-loc-pill` classes in `src/ui/sidePanel/components/promptInput/styles/agentTurn.css`; `diff` icon key in `src/ui/sidePanel/components/promptInput/icons.ts`.
