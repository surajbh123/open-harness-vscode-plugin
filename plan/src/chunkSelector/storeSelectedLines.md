# `src/chunkSelector/storeSelectedLines.ts`

## Purpose
Command handler for `JarvisChat.storeSelectedLines`, triggered from the editor right-click context menu when lines are selected.

## Behavior
1. Get the active editor via `vscode.window.activeTextEditor`. If none exists, exit early.
2. Read non-empty selections from `editor.selections`. If no text is selected, show an informational message and return.
3. For each selection, extract the selected lines and metadata into a `SelectedLineChunk`:
   - Determine `startLineIndex = selection.start.line` and `endLineIndex = selection.end.line`.
   - If the selection spans multiple lines and `selection.end.character === 0`, decrement `endLineIndex` by 1 to avoid capturing an unintended trailing line.
   - Read each line from `startLineIndex` through `endLineIndex` using `editor.document.lineAt(lineNumber).text`.
   - Build a `SelectedLineChunk` object:
     - `fileName`: `editor.document.fileName`
     - `startLine`: `startLineIndex + 1` (1-based)
     - `endLine`: `endLineIndex + 1` (1-based)
     - `lines`: extracted `string[]`
4. Append the chunk(s) to the array in `lineStore` (`src/stateStore/lineStore.ts`).
5. Log the updated array (including the newly added chunk data) via `logger.info('chunkSelector', ...)` (`src/utils/logger/logger.ts`), and wrap command execution in `try/catch` to trace any unexpected errors via `logger.error('chunkSelector', ...)`.
6. Show confirmation feedback via `vscode.window.showInformationMessage` (e.g., number of lines added and total stored chunks).

## Edge Cases
- Multiple cursors / multi-selection: creates a `SelectedLineChunk` for each non-empty selection in order.
- Single-line partial selection: captures that full line with `startLine === endLine`.
- Empty selection: guarded by `when: "editorHasSelection"` in `package.json` and double-checked in code.
