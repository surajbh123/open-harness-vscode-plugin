---
source: src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Pluggable Markdown block renderer registry supporting headings, paragraphs, code blocks, callouts, safe details accordions, lists, tables, and safe plain-text fallback.
keywords: [block-registry, markdown-renderer, details-accordion, extensible-ui, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - BlockRendererHelpers
  - BlockRendererFn
  - BlockRendererRegistry
  - createDefaultBlockRendererRegistry
depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts
  - src/ui/sidePanel/components/mermaid/client/index.ts
type_depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts
doc_hash: fbc863e0da21
---

# `src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts`

## Purpose
Decouples top-level Markdown block DOM rendering from the incremental streaming controller via a pluggable `BlockRendererRegistry`, allowing new harness output formats to be registered without modifying streaming reconciliation logic.

## Public Contract & References
### Behaviour & Side Effects
- `createDefaultBlockRendererRegistry()`: Creates a `BlockRendererRegistry` pre-registered for `heading`, `paragraph`, `code` (routing `language === 'mermaid'` to `renderMermaidDiagramCard` from `components/mermaid/client` and all other code blocks to `renderCodeBlockComponent`), `hr`, `blockquote` (with GitHub alert callouts), `details` (safe collapsible `<details>`/`<summary>`), `list` (ordered, unordered, nested, task lists), and `table` (aligned scrollable GFM tables), falling back to safe plain-text `.hk-md-fallback` rendering for unrecognized block types.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `BlockRendererHelpers` | interface | `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` |
| `BlockRendererFn` | type | _local / re-exported_ |
| `BlockRendererRegistry` | interface | `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` |
| `createDefaultBlockRendererRegistry` | `() -> BlockRendererRegistry` | `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts` — `renderCodeBlockComponent`
  - `src/ui/sidePanel/components/mermaid/client/index.ts` — `renderMermaidDiagramCard`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts` — `MarkdownBlock`, `MarkdownCalloutKind`, `MarkdownInlineNode`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->
