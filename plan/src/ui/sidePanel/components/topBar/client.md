# `src/ui/sidePanel/components/topBar/client.ts`

## Purpose
Typed client-side webview script for the `topBar` component (type-checked with DOM libs via `tsconfig.webview.json`, bundled by `esbuild` to `dist/webview/topBar/client.js`, and loaded via `<script nonce="..." src="...">`).

## Behavior
1. **Initialization**: Reuses the shared `window.__hkVsCodeApi` handle (acquiring it once if absent) and reads `window.__hkTopBarBootstrap` (`config` and `icons`), defaulting `currentTopBarConfig` to `{ title: SIDE_PANEL.TITLE, items: [] }` (`src/constants.ts`) when `bootstrap.config` is omitted (the initial UI is server-rendered; `renderTopBar` also falls back to `SIDE_PANEL.TITLE` when `config.title` is falsy).
2. **Delegated Clicks**: Listens for clicks on `button[data-topbar-id]` inside `#hk-topbar-actions` (ignoring buttons whose ID is not in `currentTopBarConfig`), updates `currentTopBarConfig`, `.is-active`, and `aria-pressed` for `tab` (mutually exclusive, always posting `active: true` and dispatching a `hk-topbar-tab-change` `CustomEvent` on `window` on every tab click) and `toggle` (independent boolean flip) items, leaves `active` `undefined` for `action` items, and posts `{ type: 'topBarAction', actionId, active }` to the extension host.
3. **Runtime Sync**: Ignores messages without a string `type`; handles `{ type: 'updateTopBarConfig', config }` (when `config` is present) to re-render the title and enabled items dynamically (skipping items with `enabled === false`), and `{ type: 'setTopBarActiveItem', actionId }` (when `actionId` is a string) to update `currentTopBarConfig` and the active tab DOM state and dispatch `hk-topbar-tab-change`.
