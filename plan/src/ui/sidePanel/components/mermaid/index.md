---
source: src/ui/sidePanel/components/mermaid/index.ts
runtime: extension-host
layer: webview-host
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Extension-host barrel re-exporting stylesheet and lazy-runtime bootstrap script loaders for the mermaid side-panel component.
keywords: [mermaid, diagrams, barrel, side-panel, webview-component]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getMermaidScript
  - getMermaidStyles
depends_on:
  - src/ui/sidePanel/components/mermaid/script.ts
  - src/ui/sidePanel/components/mermaid/styles.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 3aa63861bad8
---

# `src/ui/sidePanel/components/mermaid/index.ts`

## Purpose
Provides the extension-host public entry point for the dedicated `mermaid` side-panel component, re-exporting `getMermaidStyles` and `getMermaidScript` for injection by `ZolariSidePanelProvider`.

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/mermaid/script.ts`: `getMermaidScript`
- From `src/ui/sidePanel/components/mermaid/styles.ts`: `getMermaidStyles`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/mermaid/script.ts` — `getMermaidScript`
  - `src/ui/sidePanel/components/mermaid/styles.ts` — `getMermaidStyles`
<!-- AUTO:DEPS:END -->
