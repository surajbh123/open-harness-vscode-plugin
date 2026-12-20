---
source: src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Minimalistic borderless Read Files section grouping consecutive file-read tool calls with inline folder/operation summary, bulleted filename-only rows, repeat counts, and eye View file links.
keywords: [read-files, tool-call-group, deduplication, file-reads, assistant-turn, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ReadFilesGroupController
  - isGroupableReadToolCall
  - createReadFilesGroup
depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
  - src/ui/sidePanel/components/promptInput/config.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts
doc_hash: becaa49cd5a5
---

# `src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts`

## Purpose
Consolidates consecutive `read` tool calls inside an assistant turn bubble into a minimalistic, borderless **Read Files** section (`.hk-read-group`) displaying a single-line summary (`Read 5 files (7 operations in database/caccendra) · Done`) above bulleted filename-only rows with direct VS Code file navigation.
- **Out of scope:** Non-read tool call cards (`command`, `edit`, `search`, `mcp`, `subagent`, `other`) handled by `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`, host-side path verification (`src/ui/sidePanel/toolLocations/toolLocationVerifier.ts`), and editor opening (`src/ui/sidePanel/context/contextNavigator.ts`).

## State Machine & Lifecycle
- **Aggregate group status:** `running` (when any read is running) | `pending` (when any read is pending and none running) | `failed` (when any read failed and none are active) | `completed` (all reads completed).
- **Preserved UI state:** Maintains `isCollapsed` across streaming `upsertToolCall()` updates so user collapse/expand toggles on the header are never reset when subsequent reads arrive or complete.

## Public Contract & References
### Behaviour & Side Effects
- `isGroupableReadToolCall(toolCall)`: Returns `true` when `toolCall.kind === 'read'` and `!toolCall.hasDiff`.
- `createReadFilesGroup(state, vscode)`: Builds `.hk-read-group` and returns a `ReadFilesGroupController` with:
  - `element`: Root `.hk-read-group` container.
  - `hasToolCall(toolCallId)`: Returns whether the group owns the given `toolCallId`.
  - `upsertToolCall(toolCall)`: Inserts or updates a read tool call, deduplicates files by normalized full path while extracting targets from `locations` (preferring host-verified `displayPath`/`verified` and decoding `file:///` URIs via `parseFileLinkTarget`), falling back to JSON-parsed `inputPreview` path keys and stripped `title`. Renders a compact single-line row (`📖 Read FileName ... Done`) when exactly 1 unique file is read, or a unified rounded `.hk-read-group--multi` container with a clickable header (`Read N files (in commonDir)` left, status right) and hairline-divided monospace filename rows (`getFileBaseName`) with repeat counts (`(2×)`), non-completed row status labels, and muted eye `View` buttons that open the target file directly in VS Code (disabling navigation when `verified === false`).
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
- **Internal runtime dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `getFileBaseName`
  - `src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts` — `parseFileLinkTarget`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`, `VsCodeWebviewApi`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `ToolCallViewModel`
<!-- AUTO:DEPS:END -->

- **Webview messaging (`webview -> host`):** Clicking a filename button or per-row eye `View` button posts `openContextItem` with `{ kind: 'file' | 'lines', path, startLine?, endLine? }` to open the file in VS Code.

## Security
- **Untrusted input:** File paths and tool titles originate from external harnesses and are rendered strictly via `textContent` and `.title` attributes.
- **Webview hardening:** `insertAdjacentHTML('beforeend', ...)` is used solely for static pre-bootstrapped SVG icons (`state.icons.file`, `state.icons.image`) and static SVG constants (`BOOK_OPEN_ICON_SVG`, `EYE_ICON_SVG`).

## Invariants & Gotchas
- **Runtime boundary:** Runs inside the browser webview bundle; never import `vscode`.
- **Deduplication key:** Files are deduplicated by slash-normalized full path (not basename) while keeping row labels concise (`getFileBaseName`) and exposing full paths in hover tooltips.

## Change Coupling
- **Code siblings:** `src/ui/sidePanel/components/harnessOutput/client/index.ts`, `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`, `src/ui/sidePanel/components/promptInput/config.ts`.
- **Companion assets:** `.hk-read-group*` and `.hk-read-file-*` rules in `src/ui/sidePanel/components/harnessOutput/styles/readFilesGroup.css` imported by `src/ui/sidePanel/components/harnessOutput/styles.css`.
