---
source: src/ui/sidePanel/components/mermaid/client/index.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: minimal
status: active
stability: internal
summary: Browser barrel re-exporting the Mermaid diagram card renderer and SVG sanitizer.
keywords: [mermaid, barrel, diagrams, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - parseSafeSvgElement
  - renderMermaidDiagramCard
  - MermaidDiagramOptions
depends_on:
  - src/ui/sidePanel/components/mermaid/client/mermaidRenderer.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts
doc_hash: 63ad3447b8ce
---

# `src/ui/sidePanel/components/mermaid/client/index.ts`

## Purpose
Browser-side public entry point for the `mermaid` component, re-exporting `renderMermaidDiagramCard`, `parseSafeSvgElement`, and `MermaidDiagramOptions`.

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/mermaid/client/mermaidRenderer.ts`: `parseSafeSvgElement`, `renderMermaidDiagramCard`, `MermaidDiagramOptions`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/mermaid/client/mermaidRenderer.ts` — `MermaidDiagramOptions`, `parseSafeSvgElement`, `renderMermaidDiagramCard`
<!-- AUTO:DEPS:END -->
