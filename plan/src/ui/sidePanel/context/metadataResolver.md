---
source: src/ui/sidePanel/context/metadataResolver.ts
runtime: extension-host
layer: service
domain: context
tier: standard
status: active
stability: public-api
summary: Resolves file line counts, language IDs, folder file counts, line snippets, and Explorer drag-and-drop URIs into NewContextReference records.
keywords: [metadata-resolver, context, binary-detection, drag-and-drop, line-count, snippet-preview]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - resolveContextAttachment
  - resolveDroppedUri
depends_on:
  - src/constants.ts
  - src/stateStore/context/index.ts
  - src/ui/sidePanel/context/workspaceIndex.ts
  - src/utils/logger/logger.ts
used_by_count: 3
used_by:
  - src/ui/sidePanel/context/attachmentStagingService.ts
  - src/ui/sidePanel/context/contextMessageHandler.ts
  - src/ui/sidePanel/context/index.ts
doc_hash: 13da6eaf1dde
---

# `src/ui/sidePanel/context/metadataResolver.ts`

## Purpose
Lazily resolves metadata (`fileCount`, `lineCount`, `languageId`, `snippetPreview`) for folder, file, and line-range context attachment candidates as well as raw URIs or filesystem paths dropped from the VS Code Explorer.
- **Out of scope:** Workspace file/folder indexing (`src/ui/sidePanel/context/workspaceIndex.ts`), context storage and deduplication (`src/stateStore/context/contextStore.ts`), and webview message handling (`src/ui/sidePanel/context/contextMessageHandler.ts`).

## Data Flow
`ContextAttachmentCandidate` or `dropped rawUri` --> `resolveDroppedUri()` / `resolveContextAttachment()` --> `WorkspaceIndex.getFolderFileCount()` or `vscode.workspace.fs` / `openTextDocument()` --> `NewContextReference`

## Public Contract & References
### Behaviour & Side Effects
- `resolveContextAttachment(candidate, workspaceIndex)`: Normalizes `candidate.path` via `path.resolve`, computes fallback `relativePath` and `displayName`, and branches by `candidate.kind`:
  - `'folder'`: Queries `workspaceIndex.getFolderFileCount(resolvedPath)`.
  - `'lines'`: Clamps `startLine >= 1` and `endLine >= startLine`; if `candidate.lines` is empty, opens the document via `vscode.workspace.openTextDocument` to extract clamped lines and infer `languageId`; computes `snippetPreview` via `extractSnippetPreview`.
  - `'file'` (default): Checks open `vscode.workspace.textDocuments` first for live `lineCount` and `languageId`; otherwise stats and reads disk bytes (up to `2 MiB`), rejects binary files containing NUL bytes in the first `4096` bytes, and counts LF newlines (`-1` when binary, oversized, or unreadable; `0` when empty).
- `resolveDroppedUri(rawUri, workspaceIndex)`: Ignores blank strings, `#`-prefixed URI-list comments, and non-`file` URI schemes; stats the resolved URI to classify `Directory` vs file and delegates to `resolveContextAttachment`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `resolveContextAttachment` | `(candidate: ContextAttachmentCandidate, workspaceIndex: WorkspaceIndex) -> Promise<NewContextReference>` | `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleContextWebviewMessage()`, `handleOpenAddContextPicker()`) |
| `resolveDroppedUri` | `(rawUri: string, workspaceIndex: WorkspaceIndex) -> Promise<NewContextReference \| undefined>` | `src/ui/sidePanel/context/attachmentStagingService.ts` (`attachResourceUrisToContext()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/stateStore/context/index.ts` — `ContextAttachmentCandidate`, `extractSnippetPreview`, `getFileBaseName`, `NewContextReference`
  - `src/ui/sidePanel/context/workspaceIndex.ts` — `toWorkspaceRelativePath`, `WorkspaceIndex`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `path`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.Uri`, `vscode.FileType.Directory`, `vscode.workspace.textDocuments`, `vscode.workspace.fs.stat`, `vscode.workspace.fs.readFile`, `vscode.workspace.openTextDocument`.
- **Subprocesses & External I/O:** Reads local workspace/file bytes via `vscode.workspace.fs` (bounded by `MAX_TEXT_INSPECT_BYTES = 2 * 1024 * 1024`).

## Error Handling
- **Throws:** Never throws out of `resolveContextAttachment` or `resolveDroppedUri` for filesystem/document read errors.
- **Surfaces to user:** Silent degradation (`lineCount: -1` for unreadable files, empty `lines: []` if snippet loading fails, `undefined` for unreadable dropped URIs).
- **Logging:** Logs warnings via `logger.warn(LOG_SCOPES.WORKSPACE_CONTEXT, ...)` for file metadata read failures, snippet line load failures, and unreadable dropped URIs.

## Security
- **Untrusted input:** `resolveDroppedUri` validates drag-and-drop strings from the webview, rejecting `#` comment lines and any URI whose `scheme !== 'file'` (e.g., `http:`, `javascript:`, `untitled:`).
- **Process / I/O hardening:** Caps disk reads for line counting at `2 MiB` (`MAX_TEXT_INSPECT_BYTES`) and inspects up to `4096` bytes for NUL (`0x00`) bytes to avoid treating binary blobs as text.

## Invariants & Gotchas
- **Open document precedence:** If the target file is already open in VS Code (`vscode.workspace.textDocuments`), `resolveFileMetadata` uses the in-memory `TextDocument` rather than disk so unsaved edits and `languageId` are preserved.
- **`lineCount` sentinel semantics:** `lineCount === -1` indicates a binary, oversized (`> 2 MiB`), or unreadable file; `lineCount === 0` indicates a valid 0-byte text file.
- **Line range clamping:** When loading missing `lines` for a `'lines'` candidate, extraction clamps to `[1, doc.lineCount]`, whereas the returned `startLine`/`endLine` preserve the requested `>= 1` bounds and `lineCount` is `Math.max(1, endLine - startLine + 1)`.
- **Bare path fallback in `resolveDroppedUri`:** Strings without a `<scheme>://` prefix are parsed with `vscode.Uri.file(trimmed)`.

## Change Coupling
- **Code siblings:** Depends on `ContextAttachmentCandidate`, `NewContextReference`, `extractSnippetPreview`, and `getFileBaseName` in `src/stateStore/context`, and `WorkspaceIndex` / `toWorkspaceRelativePath` in `src/ui/sidePanel/context/workspaceIndex.ts`. Re-exported via `src/ui/sidePanel/context/index.ts` and invoked by `src/ui/sidePanel/context/contextMessageHandler.ts`.
