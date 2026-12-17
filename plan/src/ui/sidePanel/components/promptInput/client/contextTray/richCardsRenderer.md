# `src/ui/sidePanel/components/promptInput/client/contextTray/richCardsRenderer.ts`

## Purpose
Renders the dedicated `#attached-context-tray` above the composer when `attachedContext.length > 0` and `contextDisplayMode` is `'tray'` or `'both'`.

## Behavior
- Displays header with paperclip icon, smart summary (`Attached Context (N files, M folders)`), `Compact` toggle button, and `Clear All` button (posting `clearContextItems`).
- Renders metadata-rich cards for each item:
  - Folder: `relativePath` + `Folder • N files`
  - File: `displayName` + `File • N lines` (or `File • Binary`)
  - Lines: `displayName : Lstart-end` + `Lines • N lines • snippetPreview`
- Clicking a card posts `openContextItem`; clicking `×` posts `removeContextItem`.
