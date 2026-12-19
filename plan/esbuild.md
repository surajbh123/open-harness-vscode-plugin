---
source: esbuild.js
runtime: build
layer: build
domain: core
tier: standard
status: active
stability: internal
summary: Bundles the Node extension host entry point and all browser-targeted webview client/CSS assets for dev, watch, and production builds.
keywords: [esbuild, bundler, production, dev-flag, logger-stripping, webview-assets, watch]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports: []
depends_on: []
used_by_count: 0
used_by: []
doc_hash: 2b1179bcd653
---

# `esbuild.js`

## Purpose
Configures and runs dual `esbuild` build contexts: `extensionCtx` (Node CJS bundle for `src/extension.ts` -> `dist/extension.js`) and `webviewCtx` (browser IIFE bundles for webview `client.ts` and `styles.css` assets -> `dist/webview/**`).
- **Out of scope:** TypeScript type-checking (`tsconfig.json`, `tsconfig.webview.json`) and ESLint (`eslint.config.*`), which run separately via `package.json` scripts.

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **External packages:** `esbuild`, `fs`, `path`
<!-- AUTO:DEPS:END -->

- **CLI Flags:** `--production` (enables minification, disables sourcemaps, sets `__DEV__ = false`, drops `console`), `--watch` (runs both contexts in parallel watch mode).
- **Outputs:**
  - `src/extension.ts` -> `dist/extension.js` (`platform: 'node'`, `format: 'cjs'`, `external: ['vscode']`)
  - `src/ui/sidePanel/components/{bookmarks,conversationHistory,promptInput,topBar}/{client.ts,styles.css}` and `src/ui/sidePanel/components/{harnessOutput,mermaid}/styles.css` -> `dist/webview/**` (`platform: 'browser'`, `format: 'iife'`, `outbase: 'src/ui/sidePanel/components'`).
  - `node_modules/mermaid/dist/mermaid.min.js` -> copied via `copyMermaidRuntimeAsset()` to `dist/webview/mermaid/mermaid.min.js` for on-demand webview loading.

## Design Decisions (Why)
- **Dev flag & console stripping:** Injecting `define: { __DEV__: JSON.stringify(!production) }` in `extensionCtx` plus `drop: production ? ['console'] : []` in both contexts strips dev-only `console.*` branches in shipped builds (`npm run package`) while letting `src/utils/logger/logger.ts` switch from always-on dev logging to opt-in production logging via `zolari.logging.enabled`.
- **Parallel build contexts:** Running `extensionCtx` and `webviewCtx` via `Promise.all` keeps both one-shot rebuilds and `--watch` incremental builds fast.

## Invariants & Gotchas
- **New webview component assets:** Any new component `client.ts` or `styles.css` under `src/ui/sidePanel/components/` must be explicitly added to `webviewCtx.entryPoints`, or it will not be emitted to `dist/webview/`.
- **Problem matcher output:** `esbuildProblemMatcherPlugin` emits `[watch] build started` / `[watch] build finished` markers required by VS Code's background watch task matcher.
- **`external: ['vscode']`:** Must never be removed from `extensionCtx`; VS Code provides the `vscode` module at runtime.

## Change Coupling
- **Code siblings:** Webview loaders (`src/ui/sidePanel/components/*/script.ts` and `styles.ts`) load exact `dist/webview/<component>/{client.js,styles.css}` paths matching `outbase`/`outdir`.
- **Logger coupling:** `__DEV__` define is read by `src/utils/logger/logger.ts`.
- **Manifest (`package.json`):** `compile`, `package`, `watch:esbuild`, and `main: "./dist/extension.js"` depend on this script's CLI flags and output path.
