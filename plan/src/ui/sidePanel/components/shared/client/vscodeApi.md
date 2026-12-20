---
source: src/ui/sidePanel/components/shared/client/vscodeApi.ts
runtime: webview
layer: shared-utils
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Canonical `VsCodeWebviewApi` interface and singleton `getVsCodeApi()` wrapper shared across all side-panel webview IIFE bundles.
keywords: [webview, vscode-api, shared-client, singleton, ts2717]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - VsCodeWebviewApi
  - getVsCodeApi
depends_on: []
used_by_count: 21
used_by:
  - src/ui/sidePanel/components/bookmarks/client.ts
  - src/ui/sidePanel/components/conversationHistory/client.ts
  - src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts
  - src/ui/sidePanel/components/promptInput/client.ts
  - src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts
  - src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts
  - src/ui/sidePanel/components/promptInput/client/contextTray/attachmentIngestor.ts
  - src/ui/sidePanel/components/promptInput/client/contextTray/compactChipsRenderer.ts
doc_hash: 712628b42fe7
---

# `src/ui/sidePanel/components/shared/client/vscodeApi.ts`

## Purpose
Exports a single canonical `VsCodeWebviewApi<TMessage, TState>` interface (including `postMessage`, `getState`, and `setState`), global `Window.__hkVsCodeApi` augmentation, and singleton `getVsCodeApi()` accessor shared across all side-panel webview bundles (`topBar`, `bookmarks`, `promptInput`, and future `conversationHistory`).
- **Out of scope:** Component-specific state schemas (`src/ui/sidePanel/components/shared/client/webviewState.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `VsCodeWebviewApi` | interface | `src/ui/sidePanel/components/promptInput/client/state/composerState.ts`, `src/ui/sidePanel/components/shared/client/webviewState.ts` |
| `getVsCodeApi` | `() -> VsCodeWebviewApi< TMessage, TState >` | `src/ui/sidePanel/components/bookmarks/client.ts`; `src/ui/sidePanel/components/conversationHistory/client.ts`; `src/ui/sidePanel/components/promptInput/client.ts`; `src/ui/sidePanel/components/topBar/client.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- **Directory placement (`components/**/client/**/*.ts`):** Must remain under `components/shared/client/` so host `tsconfig.json` excludes it while `tsconfig.webview.json` compiles all webview bundles against one identical `Window.__hkVsCodeApi` type (preventing `TS2717` conflicts).
