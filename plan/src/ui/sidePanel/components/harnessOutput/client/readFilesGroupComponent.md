---
source: src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Grouped, deduplicated Read Files card for consecutive file-read tool calls with repeat badges, status pills, expandable output drawers, common-directory footer, and collapse toggle.
keywords: [read-files, tool-call-group, deduplication, file-reads, assistant-turn, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ReadFilesGroupController
  - isGroupableReadToolCall
  - createReadFilesGroup
depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
  - src/ui/sidePanel/components/promptInput/config.ts
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
doc_hash: abbf5bb287dc
---

# `src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts`

## Purpose
Consolidates consecutive `read` tool calls inside an assistant turn bubble into a single compact, collapsible **Read Files** card (`.hk-read-group`) so repeated file reads never flood the chat stream with repetitive individual cards.
- **Out of scope:** Non-read tool call cards (`command`, `edit`, `search`, `mcp`, `subagent`, `other`) handled by `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`, and host-side file opening handled by `src/ui/sidePanel/context/contextNavigator.ts`.

## State Machine & Lifecycle
- **Aggregate group status:** `failed` (when any read failed and none are active) | `running` (when any read is running) | `pending` (when any read is pending and none running) | `completed` (all reads completed).
- **Live timing:** Starts an elapsed timer when the first live `pending`/`running` read enters the group and freezes the duration once all reads in the group reach a terminal status; hydrated historical reads that arrive already `completed` omit the elapsed duration suffix.
- **Preserved UI state:** Maintains `isCollapsed` and per-file `expandedFileKeys` (`Set<string>`) across streaming `upsertToolCall()` updates so user toggles are never reset when subsequent reads arrive or complete.

## Public Contract & References
### Behaviour & Side Effects
- `isGroupableReadToolCall(toolCall)`: Returns `true` when `toolCall.kind === 'read'` and `!toolCall.hasDiff`.
- `createReadFilesGroup(state, vscode)`: Builds `.hk-read-group` and returns a `ReadFilesGroupController` with:
  - `element`: Root `.hk-read-group` container.
  - `hasToolCall(toolCallId)`: Returns whether the group owns the given `toolCallId`.
  - `upsertToolCall(toolCall)`: Inserts or updates a read tool call, deduplicates files by normalized full path while extracting targets from `locations` (preferring host-verified `displayPath`/`verified` and decoding `file:///` URIs via `parseFileLinkTarget`), falling back to JSON-parsed `inputPreview` path keys and stripped `title`. Displays filename-only labels (`getFileBaseName`) on every row with full path tooltips (disabling navigation when `verified === false`), repeat counts (`(2×)`), aggregate/per-file statuses, per-row `View` navigation buttons that open the target file directly in VS Code via `openContextItem`, a header `View`/`Hide` toggle for inline ANSI-stripped output drawers (with 1-click Copy), and the shared-directory footer summary.
  - `removeToolCall(toolCallId)`: Removes a tool call from the group (e.g., if a live update reclassifies its kind) and returns `true` when the group becomes empty.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ReadFilesGroupController` | interface | `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` |
| `isGroupableReadToolCall` | `(toolCall: ToolCallViewModel) -> boolean` | `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` (`upsertToolCallCard()`) |
| `createReadFilesGroup` | `(state: ComposerState, vscode: VsCodeWebviewApi) -> ReadFilesGroupController` | `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` (`createTrackedReadGroup()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `getFileBaseName`
  - `src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts` — `copyTextToClipboard`
  - `src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts` — `parseFileLinkTarget`
  - `src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts` — `stripAnsiCodes`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`, `VsCodeWebviewApi`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `ToolCallViewModel`
<!-- AUTO:DEPS:END -->

- **Webview messaging (`webview -> host`):** Clicking a filename button or per-row `View` button posts `openContextItem` with `{ kind: 'file' | 'lines', path, startLine?, endLine? }` to open the file in VS Code.

## Security
- **Untrusted input:** File paths, tool titles, and read input/output previews originate from external harnesses and are rendered strictly via `textContent` and `.title` attributes.
- **Webview hardening:** `insertAdjacentHTML('beforeend', ...)` is used solely for static pre-bootstrapped SVG icons (`state.icons.file`, `state.icons.image`, `state.icons.folder`, `state.icons.chevron`) and the static open-book SVG constant.

## Invariants & Gotchas
- **Runtime boundary:** Runs inside the browser webview bundle; never import `vscode`.
- **Deduplication key:** Files are deduplicated by slash-normalized full path (not basename) so files with identical names in different folders remain distinct rows and display disambiguated relative paths from the group's common directory.

## Change Coupling
- **Code siblings:** `src/ui/sidePanel/components/harnessOutput/client/index.ts`, `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`, `src/ui/sidePanel/components/promptInput/config.ts`.
- **Companion assets:** `.hk-read-group*` and `.hk-read-file-*` rules in `src/ui/sidePanel/components/harnessOutput/styles/readFilesGroup.css` imported by `src/ui/sidePanel/components/harnessOutput/styles.css`.
