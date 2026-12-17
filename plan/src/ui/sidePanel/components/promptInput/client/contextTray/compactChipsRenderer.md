# `src/ui/sidePanel/components/promptInput/client/contextTray/compactChipsRenderer.ts`

## Purpose
Renders lightweight removable context chips inside `#chat-context-chips` when `attachedContext.length > 0` and `contextDisplayMode` is `'chips'` or `'both'`.

## Behavior
- Renders folder, file, and line-range chips (`displayName` or `displayName : Lstart-end`) with type icons.
- Clicking a chip label posts `openContextItem`; clicking `×` posts `removeContextItem`.
- In `'chips'` mode, appends compact `Cards` (expand to tray) and `Clear All` buttons.
