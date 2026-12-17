# `src/ui/sidePanel/context/index.ts`

## Purpose
Barrel entry point exporting the extension host context engine modules (workspace index, metadata resolver, search service, IDE navigator, and webview message handler).

## Exports
- `ContextMessageHandlerDeps`, `handleContextWebviewMessage` from `./contextMessageHandler`
- `openContextItem`, `openFileInEditor`, `openSelectionInEditor`, `revealFolderInExplorer` from `./contextNavigator`
- `ContextSearchDeps`, `ContextSearchResult`, `searchContext` from `./contextSearchService`
- `resolveContextAttachment`, `resolveDroppedUri` from `./metadataResolver`
- `IndexedFileEntry`, `IndexedFolderEntry`, `WorkspaceIndex`, `WorkspaceIndexSnapshot`, `toWorkspaceRelativePath` from `./workspaceIndex`
