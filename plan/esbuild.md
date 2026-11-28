# `esbuild.js`

## Purpose
Bundles the extension (`src/extension.ts` → `dist/extension.js`) for both development and production builds.

## Planned Changes for Logger Stripping
In `esbuild.context({ ... })`:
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
   Ensures no stray `console.log` / `console.warn` / `console.error` calls remain in the final production bundle (`npm run package` / `npm run vscode:prepublish`).
