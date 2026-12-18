# `src/ui/sidePanel/components/promptInput/client/contextTray/compactChipsRenderer.ts`

## Purpose
Renders borderless, removable compact context items inside the prompt composer card for folders, files, line ranges, and staged images (rendering `.hk-image-thumb` thumbnails when `dataUrlPreview` is present). Clicking a name posts `openContextItem` to navigate to that file, line range, or folder in VS Code; clicking `×` posts `removeContextItem`. Shows a borderless `Clear All` action when multiple items are attached. Automatically caps height at 2 rows by toggling `.is-overflow-x` horizontal scrolling (with `ResizeObserver` recalculation and vertical-wheel-to-horizontal-scroll support) so attached chips never grow the prompt input beyond two rows.

## Exports
- `renderCompactContextChips(chipsEl, state, vscode): void`
