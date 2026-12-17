# `src/ui/sidePanel/context/contextMessageHandler.ts`

## Purpose
Thin webview message router handling all context-related actions on the extension host.

## Exports
- `ContextMessageHandlerDeps`: `{ contextStore, workspaceIndex, bookmarkStore, syncAttachedContext, postToWebview }`
- `handleContextWebviewMessage(message: WebviewToExtensionMessage, deps: ContextMessageHandlerDeps): boolean` — handles:
  - `searchContext`: queries `searchContext(...)` and posts `contextSearchResults` with matching `requestId`.
  - `attachContextItem`: resolves metadata via `resolveContextAttachment`, adds to `ContextStore`, syncs attached context, and posts `contextItemAttached` (including `pendingMentionId` when supplied).
  - `attachDroppedUris`: resolves dropped URIs via `resolveDroppedUri`, adds valid items to `ContextStore`, and syncs attached context.
  - `openAddContextPicker`: opens a native VS Code QuickPick offering *Add Workspace File*, *Add Workspace Folder*, or *Add Active Editor Selection*.
  - `removeContextItem` / `clearContextItems`: removes one or all items from `ContextStore` and syncs.
  - `openContextItem`: delegates to `openContextItem` in `contextNavigator.ts`.
