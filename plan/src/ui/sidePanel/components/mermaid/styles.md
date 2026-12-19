---
source: src/ui/sidePanel/components/mermaid/styles.ts
companion_sources:
  - src/ui/sidePanel/components/mermaid/styles.css
runtime: extension-host
layer: style
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Emits the webview stylesheet link tag for the bundled mermaid diagram card CSS.
keywords: [mermaid, styles, css, diagrams, webview-uri]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getMermaidStyles
depends_on: []
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/mermaid/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 8bfd183a1b43
---

# `src/ui/sidePanel/components/mermaid/styles.ts`

## Purpose
Generates the `<link rel="stylesheet">` tag loading the `esbuild`-bundled `dist/webview/mermaid/styles.css` stylesheet via `webview.asWebviewUri`.

## Companion Stylesheets (`styles.css`)
- `styles.css`: VS Code-themed styling for `.hk-mermaid-card`, header bar, Diagram/Code mode toggle group, zoom buttons, scrollable `.hk-mermaid-viewport`, centered `.hk-mermaid-canvas`, warning `.hk-mermaid-error` banner, and `.hk-mermaid-source` code view.

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getMermaidStyles` | `(webview: vscode.Webview, extensionUri: vscode.Uri) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->
