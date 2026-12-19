---
source: src/ui/sidePanel/toolLocations/toolLocationVerifier.ts
runtime: extension-host
layer: service
domain: side-panel
tier: standard
status: active
stability: internal
summary: Extracts candidate file paths from heterogeneous harness tool calls and asynchronously verifies them on disk with workspace-root and glob fallbacks plus session caching.
keywords: [tool-locations, path-verification, fallback-resolution, file-reads, cache, workspace-fs]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ToolLocationCandidateInput
  - VerifiedToolLocation
  - extractRawToolLocationsSync
  - ToolLocationVerifier
depends_on:
  - src/constants.ts
  - src/utils/logger/logger.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/harnessMessageHandler.ts
  - src/ui/sidePanel/toolLocations/index.ts
doc_hash: b0b0d9273226
---

# `src/ui/sidePanel/toolLocations/toolLocationVerifier.ts`

## Purpose
Normalizes file locations emitted by different agent harnesses (ACP `locations`, Claude `input.file_path`, Cursor `readToolCall.args.path`, `file:///` URIs, and stripped titles) into a canonical `VerifiedToolLocation` contract, and verifies paths asynchronously against disk and workspace folders without blocking live tool streaming.
- **Out of scope:** Opening files in VS Code editors (`src/ui/sidePanel/context/contextNavigator.ts`) and webview DOM rendering (`src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts`).

## Data Flow
`tool.started / tool.updated / tool.completed` --> `extractRawToolLocationsSync()` (0 ms sync render) --> `ToolLocationVerifier.verifyLocations()` (async cached fallback waterfall: direct `stat` -> `cwd`/workspace join `stat` -> unique `findFiles` suffix match -> unverified fallback) --> patched `toolCallUpdated` to webview.

## Public Contract & References
### Behaviour & Side Effects
- `extractRawToolLocationsSync(params)`: Synchronously extracts candidate file locations from explicit `params.locations` for any tool kind, and for file-oriented tools (`kind === 'read' | 'edit'`) also falls back recursively to `params.input` (checking `file_path`, `filePath`, `Path`, `path`, `target_file`, `targetFile`, `uri`, `filename`, `file`, plus nested `args`/`readToolCall`/`editToolCall` objects and line keys `StartLine`/`start_line`/`offset`/`line`) or stripped `params.title` (rejecting strings containing shell metacharacters). Decodes `file:///` and `vscode://file/` URIs and computes an immediate workspace-relative `displayPath` when possible.
- `ToolLocationVerifier.verifyLocations(rawLocations, sessionCwd?)`: Asynchronously verifies each candidate path using a bounded in-memory cache (`<= 500` entries) and in-flight Promise deduplication. Waterfall: (1) direct `vscode.workspace.fs.stat` for absolute paths, (2) join relative paths against `sessionCwd` and `vscode.workspace.workspaceFolders` with `stat`, (3) unique suffix/basename resolution via `vscode.workspace.findFiles`, (4) graceful unverified fallback (`verified: false`).
- `ToolLocationVerifier.clear()`: Clears cached and in-flight lookup maps on disposal.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ToolLocationCandidateInput` | interface | _local / re-exported_ |
| `VerifiedToolLocation` | interface | `src/ui/sidePanel/harnessMessageHandler.ts` |
| `extractRawToolLocationsSync` | `(params: ToolLocationCandidateInput) -> VerifiedToolLocation[]` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleHarnessEvent()`) |
| `ToolLocationVerifier` | class | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler`) |
| `.clear` | `() -> void` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.dispose()`) |
| `.verifyLocations` | `(rawLocations: readonly VerifiedToolLocation[], sessionCwd?: string) -> Promise<VerifiedToolLocation[]>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.verifyAndPatchToolLocations()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `path`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs:** `vscode.Uri.file`, `vscode.workspace.fs.stat`, `vscode.workspace.workspaceFolders`, `vscode.workspace.asRelativePath`, `vscode.workspace.findFiles`.

## Error Handling
- **Throws:** Never throws; filesystem `stat` errors and `findFiles` errors are caught internally and fall through to the next fallback stage or return `verified: false`.
- **Logging:** Emits debug diagnostics via `logger.debug` under `LOG_SCOPES.SIDE_PANEL` when fallback resolution succeeds or fails.

## Invariants & Gotchas
- **Zero-blocking streaming:** `extractRawToolLocationsSync` always returns synchronously so webview cards display filenames immediately; `verifyLocations` runs asynchronously afterward and only emits a patch when path/display/verification state changes.
- **Glob escaping:** Basename characters with glob meaning (`*`, `?`, `[`, `]`, `{`, `}`) are escaped before calling `vscode.workspace.findFiles`.
- **Ambiguity guard:** Fallback #3 (`findFiles`) only marks a match as `verified: true` when exactly 1 candidate matches the path suffix/basename, preventing wrong-file navigation on duplicate filenames.

## Change Coupling
- **Code siblings:** `src/ui/sidePanel/toolLocations/index.ts`, `src/ui/sidePanel/harnessMessageHandler.ts`, `src/ui/sidePanel/components/promptInput/config.ts`, `src/harness/adapters/acpHarnessAdapter.ts`, `src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts`.
