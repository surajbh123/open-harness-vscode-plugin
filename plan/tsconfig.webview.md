# `tsconfig.webview.json`

## Purpose
Dedicated TypeScript configuration for browser-targeted webview scripts (`src/ui/sidePanel/components/**/client.ts` and `src/ui/sidePanel/components/**/client/**/*.ts`).

## Key Options
- `include`: `["src/ui/sidePanel/components/**/client.ts", "src/ui/sidePanel/components/**/client/**/*.ts"]` — matched by the corresponding `exclude` entries in `tsconfig.json` so Node extension type-checking stays free of DOM globals.
- `lib`: `["ES2022", "DOM", "DOM.Iterable"]` — provides strict DOM typing for webview scripts while keeping the main Node extension `tsconfig.json` free of browser globals.
- `types`: `["node"]` — allows type-only transitive imports from shared extension modules (e.g., `messageStore.ts`) to resolve cleanly.
- `module`: `"ESNext"`, `moduleResolution`: `"Bundler"`, `strict`: `true`, `noEmit`: `true` — type-checked via `npm run check-types` (`tsc --noEmit && tsc -p tsconfig.webview.json --noEmit`) and bundled by `esbuild`.
