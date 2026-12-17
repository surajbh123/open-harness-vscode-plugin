# `src/ui/sidePanel/context/metadataResolver.ts`

## Purpose
Lazily resolves metadata (`fileCount`, `lineCount`, `languageId`, `snippetPreview`) for attached folders, files, line ranges, and Explorer drag-and-drop URIs.

## Exports
- `resolveContextAttachment(candidate: ContextAttachmentCandidate, workspaceIndex: WorkspaceIndex): Promise<NewContextReference>` — resolves folder file counts via `WorkspaceIndex`, file line counts from open documents or disk (falling back to `-1` for binary/oversized/unreadable files), and line-range snippets (loading from `openTextDocument` when `lines` are omitted).
- `resolveDroppedUri(rawUri: string, workspaceIndex: WorkspaceIndex): Promise<NewContextReference | undefined>` — parses `file://` or filesystem path strings, checks `vscode.workspace.fs.stat` to distinguish folders from files, and resolves full metadata.
