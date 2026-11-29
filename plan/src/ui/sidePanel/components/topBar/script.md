# `src/ui/sidePanel/components/topBar/script.ts`

## Purpose
Generates the inline webview script that wires click handling, active tab/toggle state updates, and runtime `updateTopBarConfig` / `setTopBarActiveItem` messages for the `topBar` component.

## Exports
- `getTopBarScript(initialConfig: TopBarConfig = DEFAULT_TOP_BAR_CONFIG): string` — serializes initial config and `TOP_BAR_ICONS` safely for `<script>` embedding, reuses the shared `window.__hkVsCodeApi` handle (acquiring it once if absent), handles delegated clicks on `[data-topbar-id]` buttons, updates `.is-active` / `aria-pressed` for `tab` (mutually exclusive) and `toggle` (independent) items, posts `{ type: 'topBarAction', actionId, active }` to the extension host, and re-renders the title and items dynamically on `updateTopBarConfig` or updates selection on `setTopBarActiveItem`.
