---
source: src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: full
status: active
stability: internal
summary: XSS-safe incremental streaming Markdown DOM renderer that freezes completed top-level blocks across deltas and batches rapid updates onto requestAnimationFrame.
keywords: [markdown-renderer, streaming-dom, incremental-diff, raf-batching, xss-safe, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - MarkdownRenderContext
  - StreamingMarkdownController
  - renderInlineNodes
  - renderMarkdownBlock
  - createStreamingMarkdownController
depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts
  - src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts
  - src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 3
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/harnessOutput/client/reasoningComponent.ts
  - src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
doc_hash: 63a111fbb927
---

# `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts`

## Purpose
Renders parsed `MarkdownBlock` and `MarkdownInlineNode` ASTs into pure DOM nodes (zero `innerHTML` on model content) and provides an incremental streaming controller that updates assistant responses smoothly without flickering or destroying user text selections.

## Data Flow
`appendDelta(delta)` -> raw buffer -> `requestAnimationFrame` -> `parseMarkdownBlocks(rawText)` -> prefix block source diff (frozen prefix stays untouched in DOM) -> `renderMarkdownBlock()` for changed trailing blocks -> `finalize(finalText)` settles final state.

## Public Contract & References
### Behaviour & Side Effects
- `renderInlineNodes(nodes, context)`: Converts inline AST nodes (`text`, `break`, `code`, `strong`, `em`, `del`, `link`) into a `DocumentFragment`, promoting inline `path:line` code citations (`parseInlineCodeFileRef`) and file links to `renderFileLinkPill` and HTTP(S) links to `renderExternalLinkAnchor`.
- `renderMarkdownBlock(block, context)`: Dispatches block rendering through `context.registry ?? defaultBlockRegistry` (`BlockRendererRegistry`).
- `createStreamingMarkdownController(container, context)`: Returns a stateful `StreamingMarkdownController` (`setText`, `appendDelta`, `finalize`, `getText`) that strips ANSI sequences, preserves unchanged leading top-level block elements across deltas so earlier paragraphs, selections, and code block wrap states never reset while streaming, and auto-wraps standalone JSON payloads via `normalizeRawJsonResponse` on `setText`/`finalize`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `MarkdownRenderContext` | interface | `src/ui/sidePanel/components/harnessOutput/client/reasoningComponent.ts` |
| `StreamingMarkdownController` | interface | `src/ui/sidePanel/components/harnessOutput/client/reasoningComponent.ts`, `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` |
| `renderInlineNodes` | `(nodes: readonly MarkdownInlineNode[], context: MarkdownRenderContext) -> DocumentFragment` | _entry point / internal_ |
| `renderMarkdownBlock` | `(block: MarkdownBlock, context: MarkdownRenderContext) -> HTMLElement` | _entry point / internal_ |
| `createStreamingMarkdownController` | `(container: HTMLElement, context: MarkdownRenderContext) -> StreamingMarkdownController` | `src/ui/sidePanel/components/harnessOutput/client/reasoningComponent.ts` (`createReasoningBlock()`); `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` (`getOrCreateBodyController()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts` — `BlockRendererHelpers`, `BlockRendererRegistry`, `createDefaultBlockRendererRegistry`
  - `src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts` — `isSafeExternalHref`, `parseFileLinkTarget`, `parseInlineCodeFileRef`, `renderExternalLinkAnchor`, `renderFileLinkPill`
  - `src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts` — `MarkdownBlock`, `MarkdownInlineNode`, `parseMarkdownBlocks`
  - `src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts` — `normalizeRawJsonResponse`, `stripAnsiCodes`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->

## Security
- Builds every content node via `document.createElement` and `textContent`; unsupported link schemes render as plain text.

## Performance & Async Behaviour
- Coalesces bursty streaming deltas into one DOM reconciliation pass per animation frame (`requestAnimationFrame`) and re-renders only trailing blocks whose raw source changed.
