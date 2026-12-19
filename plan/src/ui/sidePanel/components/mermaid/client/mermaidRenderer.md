---
source: src/ui/sidePanel/components/mermaid/client/mermaidRenderer.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: full
status: active
stability: internal
summary: Renders interactive Mermaid diagram cards with lazy script loading, CSP-safe SVG sanitization, Diagram/Code toggle, zoom controls, Copy Source/SVG, live VS Code theme syncing, and syntax-error fallback.
keywords: [mermaid, diagrams, svg-sanitization, lazy-load, zoom, theme-sync, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - MermaidDiagramOptions
  - parseSafeSvgElement
  - renderMermaidDiagramCard
depends_on: []
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts
  - src/ui/sidePanel/components/mermaid/client/index.ts
doc_hash: 306426f5a886
---

# `src/ui/sidePanel/components/mermaid/client/mermaidRenderer.ts`

## Purpose
Renders Mermaid diagrams inside the side-panel webview as interactive, theme-aware cards while keeping initial webview load fast through on-demand runtime script injection and strict SVG sanitization.

## Data Flow
`renderMermaidDiagramCard(options)` -> (if `closed === false`: streaming source preview) -> (once `closed !== false`: `loadMermaidRuntime()` injects `<script nonce src=".../mermaid.min.js">` once) -> `mermaid.initialize(strict, theme)` -> `mermaid.render()` -> `parseSafeSvgElement()` -> `.hk-mermaid-canvas` (with `MutationObserver` re-rendering on VS Code theme change).

## Public Contract & References
### Behaviour & Side Effects
- `parseSafeSvgElement(svgMarkup)`: Parses SVG via `DOMParser('image/svg+xml')` (with HTML5 `text/html` fallback so `<foreignObject>` labels containing HTML `<br>` tags parse cleanly), strips `<script>` elements, `on*` event attributes, and `javascript:` `href`/`xlink:href` links, and imports the cleaned `<svg>` node into `document`.
- `renderMermaidDiagramCard(options)`: Builds `.hk-mermaid-card` with streaming source preview while `!closed`, lazy-loaded serialized (`enqueueMermaidRender`) Mermaid SVG rendering once closed, `Diagram`/`Code` view switch, zoom controls (`50%`–`250%` in `25%` steps + `100%` reset), `Copy` (raw Mermaid source) and `SVG` (rendered SVG markup) buttons, live VS Code theme change re-rendering via `MutationObserver`, and a warning banner + automatic fallback to source view on Mermaid syntax errors.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `MermaidDiagramOptions` | interface | _local / re-exported_ |
| `parseSafeSvgElement` | `(svgMarkup: string) -> SVGSVGElement \| null` | _entry point / internal_ |
| `renderMermaidDiagramCard` | `(options: MermaidDiagramOptions) -> HTMLDivElement` | `src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts` (`createDefaultBlockRendererRegistry()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

## Security
- Initializes Mermaid with `securityLevel: 'strict'` and `suppressErrorRendering: true`, lazy-loads only the local extension-bundled `mermaid.min.js` using the CSP nonce, and defensively sanitizes parsed SVG DOM nodes before mounting.
