# `src/ui/sidePanel/context/workspaceIndex.ts`

## Purpose
Maintains a cached in-memory index of workspace files and unique ancestor folders (with recursive file counts) to power fast `@` and `@F:` mention picker queries.

## Exports
- `IndexedFileEntry`, `IndexedFolderEntry`, `WorkspaceIndexSnapshot`
- `toWorkspaceRelativePath(fsPath: string): string` — returns workspace-relative POSIX path, prefixing workspace folder name in multi-root workspaces.
- `export class WorkspaceIndex implements vscode.Disposable`:
  - Uses `vscode.workspace.findFiles('**/*', DEFAULT_EXCLUDE_GLOB, 5000)` to index files and aggregate folder counts up to each workspace root.
  - Registers `vscode.workspace.createFileSystemWatcher('**/*')` (create/delete) and `vscode.workspace.onDidChangeWorkspaceFolders` to lazily invalidate the cache.
  - `getSnapshot(): Promise<WorkspaceIndexSnapshot>` — returns cached snapshot or builds it once (coalescing concurrent calls).
  - `getFolderFileCount(folderPath: string): Promise<number>` — returns recursive file count for a folder.
  - `invalidate(): void` and `dispose(): void`.
