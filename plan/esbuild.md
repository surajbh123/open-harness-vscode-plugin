# `esbuild.js`

## Purpose
Bundles the extension (`src/extension.ts` → `dist/extension.js`) and the browser-targeted webview assets (`client.ts` and `styles.css` → `dist/webview/...`) for both development and production builds.

## Build Contexts
1. **Extension bundle (`extensionCtx`)**:
   - Entry: `src/extension.ts` → `dist/extension.js` (`platform: 'node'`, `format: 'cjs'`, `external: ['vscode']`).
2. **Webview asset bundle (`webviewCtx`)**:
   - Entries:
     - `src/ui/sidePanel/components/bookmarks/client.ts` → `dist/webview/bookmarks/client.js`
     - `src/ui/sidePanel/components/bookmarks/styles.css` → `dist/webview/bookmarks/styles.css`
     - `src/ui/sidePanel/components/promptInput/client.ts` → `dist/webview/promptInput/client.js`
     - `src/ui/sidePanel/components/promptInput/styles.css` → `dist/webview/promptInput/styles.css`
     - `src/ui/sidePanel/components/topBar/client.ts` → `dist/webview/topBar/client.js`
     - `src/ui/sidePanel/components/topBar/styles.css` → `dist/webview/topBar/styles.css`
   - Options: `platform: 'browser'`, `format: 'iife'`, `outbase: 'src/ui/sidePanel/components'`, `outdir: 'dist/webview'`, `minify: production`, `sourcemap: !production`.
   - Both contexts run in parallel for `watch` and one-shot `rebuild` / `dispose`.

## Logger Stripping (Implemented)
In `extensionCtx`:
1. **`define`**:
   ```js
   define: {
     __DEV__: JSON.stringify(!production),
   }
   ```
   Replaces `__DEV__` with `true` in dev builds and `false` in `--production` builds so esbuild dead-code-eliminates all dev-only logger blocks.
2. **`drop`**:
   ```js
   drop: production ? ['console'] : [],
   ```
   Applied to both `extensionCtx` and `webviewCtx` so no stray `console.log` / `console.warn` / `console.error` calls remain in production builds (`npm run package` / `npm run vscode:prepublish`).
