# `src/ui/sidePanel/context/contextMessageHandler.ts`

## Purpose
Routes context-related webview messages (`searchContext`, `attachContextItem`, `attachDroppedUris`, `attachImageData`, `openAddContextPicker`, `removeContextItem`, `clearContextItems`, `openContextItem`) on the extension host.

## Exports
- `ContextMessageHandlerDeps` — `{ contextStore, workspaceIndex, bookmarkStore, storageUri?, syncAttachedContext, postToWebview }`.
- `handleContextWebviewMessage(message, deps): boolean`.

## Behavior
- `attachImageData`: decodes base64 dropped/pasted images, computes SHA-256, writes the staged file to `storageUri/clipboard-images/<sha256>.<ext>` (falling back to OS tmpdir), creates a `dataUrlPreview` (≤ 256 KB), attaches an `ImageContextReference` into `ContextStore`, and syncs the webview.
- Handles workspace search (`searchContext`), QuickPick attachment (`openAddContextPicker`), drag-and-drop URIs (`attachDroppedUris`), removal/clearing, and editor navigation (`openContextItem`).
