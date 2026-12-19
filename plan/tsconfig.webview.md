---
source: tsconfig.webview.json
runtime: build
layer: build
domain: core
tier: minimal
status: active
stability: internal
summary: Dedicated browser-targeted TypeScript configuration for webview client scripts under src/ui/sidePanel/components/**/client*.ts.
keywords: [tsconfig, webview, dom-types, typecheck, bundler]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports: []
depends_on: []
used_by_count: 0
used_by: []
doc_hash: 520204ac1708
---

# `tsconfig.webview.json`

## Purpose
Provides strict DOM-enabled TypeScript type-checking (`lib: ["ES2022", "DOM", "DOM.Iterable"]`, `moduleResolution: "Bundler"`, `noEmit: true`) exclusively for browser-bundled webview scripts so Node extension-host code checked by `tsconfig.json` stays free of DOM globals.
- **Out of scope:** Extension-host TypeScript checking (`tsconfig.json`) and JS emission/bundling (`esbuild.js`).

## Invariants & Gotchas
- **Mirror with `tsconfig.json`:** `include` (`src/ui/sidePanel/components/**/client.ts` and `client/**/*.ts`) must exactly match `exclude` in `tsconfig.json`.
- **`types: ["node"]`:** Retained intentionally so type-only transitive imports from shared extension modules (e.g., `src/stateStore/messageStore.ts`) resolve without pulling Node runtime code into the browser bundle.

## Change Coupling
- **Config & scripts:** Must stay aligned with `tsconfig.json` (`exclude`), `package.json` (`check-types`), and `scripts/sync-plan-docs.mjs` (loads both tsconfigs for AST analysis).
