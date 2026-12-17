# `src/ui/sidePanel/context/contextNavigator.ts`

## Purpose
Provides direct IDE navigation actions invoked when users click context chips, rich cards, inline message pills, or quick-action reference rows.

## Exports
- `revealFolderInExplorer(folderPath: string): Promise<void>` — validates the path is a directory via `vscode.workspace.fs.stat` and executes `revealInExplorer`, logging and warning gracefully if missing.
- `openFileInEditor(filePath: string): Promise<void>` — opens the file in VS Code with `preview: false`.
- `openSelectionInEditor(filePath: string, startLine: number, endLine: number): Promise<void>` — opens the file, clamps the 1-based inclusive range to `[1, document.lineCount]`, selects it, and centers it in the editor.
- `openContextItem(target: ContextNavigationTarget): Promise<void>` — dispatches `folder`, `file`, and `lines` targets to the corresponding helper.
