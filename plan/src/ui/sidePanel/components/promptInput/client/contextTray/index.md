# `src/ui/sidePanel/components/promptInput/client/contextTray/index.ts`

## Purpose
Barrel exports and unified `renderAttachedContext` coordinator for the Attached Context tray, compact composer chips, and drag-and-drop handler.

## Exports
- `renderRichContextTray` from `./richCardsRenderer`
- `renderCompactContextChips` from `./compactChipsRenderer`
- `attachContextDropZone` from `./dropZoneHandler`
- `renderAttachedContext(trayEl, chipsEl, state, vscode)` — renders the tray and/or compact chips according to `state.contextDisplayMode` (`'tray' | 'chips' | 'both'`) and wires the one-click `Compact` / `Cards` toggle.
