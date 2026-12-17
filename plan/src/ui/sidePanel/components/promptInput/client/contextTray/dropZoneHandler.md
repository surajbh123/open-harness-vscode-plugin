# `src/ui/sidePanel/components/promptInput/client/contextTray/dropZoneHandler.ts`

## Purpose
Enables dragging files or folders from VS Code Explorer directly onto `#composer-drop-zone` to attach them to the prompt's Attached Context.

## Exports
- `attachContextDropZone(dropZoneEl, vscode)` — tracks drag enter/leave depth to toggle `.is-drag-over`, extracts URIs from `text/uri-list`, `codeeditors`, or `text/plain`, and posts `{ type: 'attachDroppedUris', uris }`.
