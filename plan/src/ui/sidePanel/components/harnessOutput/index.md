---
source: src/ui/sidePanel/components/harnessOutput/index.ts
runtime: extension-host
layer: webview-host
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Extension-host barrel re-exporting the stylesheet loader for the harnessOutput side-panel component.
keywords: [harness-output, barrel, side-panel, webview-component, markdown]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getHarnessOutputStyles
depends_on:
  - src/ui/sidePanel/components/harnessOutput/styles.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 11d04e8c481d
---

# `src/ui/sidePanel/components/harnessOutput/index.ts`

## Purpose
Provides the extension-host public entry point for the `harnessOutput` side-panel component, re-exporting `getHarnessOutputStyles` for injection into `ZolariSidePanelProvider`.

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/harnessOutput/styles.ts`: `getHarnessOutputStyles`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/styles.ts` — `getHarnessOutputStyles`
<!-- AUTO:DEPS:END -->
