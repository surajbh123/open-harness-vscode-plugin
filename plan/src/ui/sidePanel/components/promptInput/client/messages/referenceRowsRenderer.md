# `src/ui/sidePanel/components/promptInput/client/messages/referenceRowsRenderer.ts`

## Purpose
UI-only renderer for stacked context summary rows inside user messages and full-width quick-action reference rows (`Jump to folder ↗`, `Open ↗`, `Preview lines ↗`).

## Exports
- `renderUserContextRows(items, icons, vscode)` — renders compact stacked rows with kind badges (`Folder`, `File`, `Lines`) and `Jump ↗` / `Open ↗` / `Preview ↗` actions.
- `renderQuickActionRows(items, icons, vscode)` — renders full-width quick-action rows (`Jump to folder ↗`, `Open ↗`, `Preview lines ↗`).
- Clicking the main label posts `openContextItem`; clicking `Preview` / `Preview lines` on a `lines` row with cached lines toggles an inline `<pre>` snippet preview drawer.
