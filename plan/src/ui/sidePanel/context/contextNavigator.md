---
source: src/ui/sidePanel/context/contextNavigator.ts
runtime: extension-host
layer: service
domain: context
tier: standard
status: active
stability: public-api
summary: Executes VS Code IDE navigation actions to reveal folders in Explorer, open absolute or workspace-relative files/line ranges, and open validated external HTTP(S) URLs.
keywords: [context-navigator, editor-navigation, reveal-in-explorer, line-range, selection, context]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - revealFolderInExplorer
  - openFileInEditor
  - openSelectionInEditor
  - openContextItem
  - openExternalUrl
depends_on:
  - src/constants.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/stateStore/context/index.ts
used_by_count: 3
used_by:
  - src/ui/sidePanel/context/contextMessageHandler.ts
  - src/ui/sidePanel/context/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 1612ef96bf4c
---

# `src/ui/sidePanel/context/contextNavigator.ts`

## Purpose
Executes IDE navigation actions triggered when users click attached context chips, rich cards, inline message pills, or reference rows—revealing folders in VS Code Explorer, opening files, or jumping to and highlighting specific line ranges.
- **Out of scope:** Webview message routing (`src/ui/sidePanel/context/contextMessageHandler.ts`), context storage (`src/stateStore/context/contextStore.ts`), and webview click handling (`src/ui/sidePanel/components/promptInput/*`).

## Public Contract & References
### Behaviour & Side Effects
- `revealFolderInExplorer(folderPath)`: Resolves absolute or workspace-relative paths via `resolveLocalFileUri`, verifies the path exists and has `vscode.FileType.Directory` via `vscode.workspace.fs.stat`, then executes the built-in `revealInExplorer` command.
- `openFileInEditor(filePath)`: Resolves absolute or workspace-relative paths, opens text files via `vscode.workspace.openTextDocument` and `vscode.window.showTextDocument(document, { preview: false })`, collapses any stale non-empty or multi-cursor selection to a single caret at `editor.selection.start` so plain file links do not display prior highlights, and falls back to `vscode.commands.executeCommand('vscode.open', uri, { preview: false })` when `openTextDocument` rejects (e.g., images and binary files).
- `openSelectionInEditor(filePath, startLine, endLine)`: Resolves absolute or workspace-relative paths, opens the file with `{ preview: false }`, converts 1-based inclusive line bounds to 0-based indices clamped to `[0, document.lineCount - 1]`, selects through the end of `endIdx`, and reveals the range centered (`vscode.TextEditorRevealType.InCenter`).
- `openContextItem(target)`: Dispatches `'folder'` to `revealFolderInExplorer`, `'lines'` (when `typeof target.startLine === 'number'`) to `openSelectionInEditor` (defaulting `endLine` to `startLine`), and all other targets (`'file'`, `'image'`, or `'lines'` without `startLine`) to `openFileInEditor`.
- `openExternalUrl(rawUrl)`: Parses `rawUrl` with `new URL(...)`, rejects non-`http:`/`https:` protocols with a warning log, and delegates valid links to `vscode.env.openExternal`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `revealFolderInExplorer` | `(folderPath: string) -> Promise<void>` | _entry point / internal_ |
| `openFileInEditor` | `(filePath: string) -> Promise<void>` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleWebviewMessage()`) |
| `openSelectionInEditor` | `(filePath: string, startLine: number, endLine: number) -> Promise<void>` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleWebviewMessage()`) |
| `openContextItem` | `(target: ContextNavigationTarget) -> Promise<void>` | `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleContextWebviewMessage()`) |
| `openExternalUrl` | `(rawUrl: string) -> Promise<void>` | `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleContextWebviewMessage()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/stateStore/context/index.ts` — `ContextNavigationTarget`
- **External packages:** `path`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.Uri.file`, `vscode.workspace.fs.stat`, `vscode.FileType.Directory`, `vscode.commands.executeCommand('revealInExplorer', uri)`, `vscode.workspace.openTextDocument`, `vscode.window.showTextDocument`, `vscode.Range`, `vscode.Selection`, `vscode.TextEditorRevealType.InCenter`, `vscode.window.showWarningMessage`, `vscode.window.showErrorMessage`.

## Error Handling
- **Throws:** Never throws; all public functions wrap VS Code API calls in `try/catch`.
- **Surfaces to user:** Displays `showWarningMessage` when a folder is missing or not a directory, and `showErrorMessage` when a file or selection cannot be opened.
- **Logging:** Logs under `LOG_SCOPES.WORKSPACE_CONTEXT` (`logger.warn` for folder reveal failures, `logger.error` for file/selection open failures).

## Invariants & Gotchas
- **1-based inclusive line bounds:** `openSelectionInEditor` expects 1-based `startLine`/`endLine` and safely clamps out-of-range values if the file has shortened since the reference was created.
- **Pinned editor tabs:** Both `openFileInEditor` and `openSelectionInEditor` pass `{ preview: false }` so navigating between multiple context items does not overwrite the active preview tab.
- **Directory verification before reveal:** `revealFolderInExplorer` checks `(stat.type & vscode.FileType.Directory) !== 0` before running `revealInExplorer`, avoiding misleading file reveals.

## Change Coupling
- **Code siblings:** Consumes `ContextNavigationTarget` from `src/stateStore/context`. Re-exported via `src/ui/sidePanel/context/index.ts`; invoked by `src/ui/sidePanel/context/contextMessageHandler.ts` and `src/ui/sidePanel/sidePanelProvider.ts`.
