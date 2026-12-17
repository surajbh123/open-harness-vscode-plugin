# `src/ui/sidePanel/components/topBar/client.ts`

## Purpose
Typed client-side webview script for the `topBar` component (type-checked with DOM libs via `tsconfig.webview.json`, bundled by `esbuild` to `dist/webview/topBar/client.js`, and loaded via `<script nonce="..." src="...">`).

## Behavior
1. **Initialization**: Reuses the shared `window.__hkVsCodeApi` handle (acquiring it once if absent) and reads `window.__hkTopBarBootstrap` (`config` and `icons`), falling back to `SIDE_PANEL.TITLE` (`src/constants.ts`) when `config.title` is omitted.
2. **Delegated Clicks**: Listens for clicks on `[data-topbar-id]` buttons inside `#hk-topbar-actions`, updates `.is-active` and `aria-pressed` for `tab` (mutually exclusive) and `toggle` (independent) items, dispatches a `hk-topbar-tab-change` `CustomEvent` on `window` when a tab changes, and posts `{ type: 'topBarAction', actionId, active }` to the extension host.
3. **Runtime Sync**: Handles `{ type: 'updateTopBarConfig', config }` to re-render the title and items dynamically, and `{ type: 'setTopBarActiveItem', actionId }` to update the active tab selection and dispatch `hk-topbar-tab-change`.
