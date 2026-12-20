---
source: src/ui/sidePanel/components/harnessOutput/client/commandGroupComponent.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Collapsible grouped Commands accordion consolidating consecutive command tool calls with monospace $ rows, per-command Output drawers, and 1-click copy actions.
keywords: [commands, tool-call-group, accordion, terminal, assistant-turn, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - CommandGroupController
  - isGroupableCommandToolCall
  - createCommandGroup
depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/config.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts
doc_hash: f895f2866f6b
---

# `src/ui/sidePanel/components/harnessOutput/client/commandGroupComponent.ts`

## Purpose
Consolidates consecutive `command` tool calls inside an assistant turn bubble into a single collapsible rounded **Commands** accordion (`.hk-cmd-group`) displaying a summary header (`>_ Ran N commands ... Done ^`) above monospace `$` command rows with per-command expandable `Output` drawers and 1-click clipboard copy icons.
- **Out of scope:** Read-file grouping (`src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts`), non-grouped tool call cards (`src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`), and cooperative tool approval cards (`src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts`).

## State Machine & Lifecycle
- **Aggregate group status:** `running` (any command running) | `pending` (any pending and none running) | `failed` (any failed and none active) | `completed` (all completed).
- **Preserved UI state:** Maintains `isCollapsed` and `openOutputIds` across streaming `upsertToolCall()` updates so user collapse/expand toggles on the group header and per-row `Output` drawers are preserved while commands stream and finish.

## Public Contract & References
### Behaviour & Side Effects
- `isGroupableCommandToolCall(toolCall)`: Returns `true` when `toolCall.kind === 'command'` and `!toolCall.hasDiff`.
- `createCommandGroup()`: Builds `.hk-cmd-group` and returns a `CommandGroupController` with:
  - `element`: Root `.hk-cmd-group` container.
  - `hasToolCall(toolCallId)`: Returns whether the group owns the given `toolCallId`.
  - `upsertToolCall(toolCall)`: Inserts or updates a command tool call in insertion order, strips ANSI codes via `stripAnsiCodes`, renders the collapsible header and `$` command rows with inline `Output` toggle buttons and copy icon buttons (`copyTextToClipboard`).
  - `removeToolCall(toolCallId)`: Removes a tool call from the group (e.g., if reclassified) and returns `true` when the group becomes empty.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `CommandGroupController` | interface | `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` |
| `isGroupableCommandToolCall` | `(toolCall: ToolCallViewModel) -> boolean` | `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` (`upsertToolCallCard()`) |
| `createCommandGroup` | `() -> CommandGroupController` | `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` (`createTrackedCommandGroup()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts` — `copyTextToClipboard`
  - `src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts` — `stripAnsiCodes`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/config.ts` — `ToolCallViewModel`
<!-- AUTO:DEPS:END -->

## Security
- **Untrusted input:** Command titles, input previews, and output previews originate from external agent harnesses and are rendered strictly via `textContent` and `.title` attributes.
- **Webview hardening:** `insertAdjacentHTML('beforeend', ...)` is used solely for static inline SVG icon constants (`TERMINAL_ICON_SVG`, `CHEVRON_UP_ICON_SVG`, `COPY_ICON_SVG`, `CHECK_ICON_SVG`).

## Change Coupling
- **Code siblings:** `src/ui/sidePanel/components/harnessOutput/client/index.ts`, `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`, `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`.
- **Companion assets:** `.hk-cmd-group*` and `.hk-cmd-row*` rules in `src/ui/sidePanel/components/harnessOutput/styles/commandGroup.css` imported by `src/ui/sidePanel/components/harnessOutput/styles.css`.
