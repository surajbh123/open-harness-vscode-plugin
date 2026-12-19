---
source: src/ui/sidePanel/components/harnessOutput/client/index.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: minimal
status: active
stability: internal
summary: Browser barrel re-exporting harnessOutput Markdown parser, streaming renderer, code block, file link, reasoning, grouped read-files, and response footer components.
keywords: [harness-output, barrel, markdown, streaming, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - createDefaultBlockRendererRegistry
  - BlockRendererFn
  - BlockRendererHelpers
  - BlockRendererRegistry
  - copyTextToClipboard
  - renderCodeBlockComponent
  - isSafeExternalHref
  - parseFileLinkTarget
  - parseInlineCodeFileRef
  - renderExternalLinkAnchor
  - renderFileLinkPill
  - ParsedFileLinkTarget
  - parseInlineMarkdown
  - parseMarkdownBlocks
  - MarkdownBlock
  - MarkdownCalloutKind
  - MarkdownInlineNode
  - MarkdownListItem
  - MarkdownTableAlignment
  - createStreamingMarkdownController
  - renderInlineNodes
  - renderMarkdownBlock
  - MarkdownRenderContext
  - StreamingMarkdownController
  - createStreamingOutputNormalizer
  - normalizeRawJsonResponse
  - splitEmbeddedThoughts
  - stripAnsiCodes
  - NormalizedStreamChunk
  - SplitEmbeddedThoughtsResult
  - StreamingOutputNormalizer
  - createReasoningBlock
  - ReasoningBlockController
  - createReadFilesGroup
  - isGroupableReadToolCall
  - ReadFilesGroupController
  - renderResponseFooter
  - ResponseFooterOptions
depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts
  - src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts
  - src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts
  - src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts
  - src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/reasoningComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts
used_by:
  - src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts
doc_hash: 53580d723bae
---

# `src/ui/sidePanel/components/harnessOutput/client/index.ts`

## Purpose
Central browser-bundle barrel exposing all `harnessOutput` webview UI components for consumption by `assistantTurnRenderer.ts` and future side-panel views.

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts`: `createDefaultBlockRendererRegistry`, `BlockRendererFn`, `BlockRendererHelpers`, `BlockRendererRegistry`
- From `src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts`: `copyTextToClipboard`, `renderCodeBlockComponent`
- From `src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts`: `isSafeExternalHref`, `parseFileLinkTarget`, `parseInlineCodeFileRef`, `renderExternalLinkAnchor`, `renderFileLinkPill`, `ParsedFileLinkTarget`
- From `src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts`: `parseInlineMarkdown`, `parseMarkdownBlocks`, `MarkdownBlock`, `MarkdownCalloutKind`, `MarkdownInlineNode`, `MarkdownListItem`, `MarkdownTableAlignment`
- From `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts`: `createStreamingMarkdownController`, `renderInlineNodes`, `renderMarkdownBlock`, `MarkdownRenderContext`, `StreamingMarkdownController`
- From `src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts`: `createStreamingOutputNormalizer`, `normalizeRawJsonResponse`, `splitEmbeddedThoughts`, `stripAnsiCodes`, `NormalizedStreamChunk`, `SplitEmbeddedThoughtsResult`, `StreamingOutputNormalizer`
- From `src/ui/sidePanel/components/harnessOutput/client/reasoningComponent.ts`: `createReasoningBlock`, `ReasoningBlockController`
- From `src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts`: `createReadFilesGroup`, `isGroupableReadToolCall`, `ReadFilesGroupController`
- From `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts`: `renderResponseFooter`, `ResponseFooterOptions`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts` — `BlockRendererFn`, `BlockRendererHelpers`, `BlockRendererRegistry`, `createDefaultBlockRendererRegistry`
  - `src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts` — `copyTextToClipboard`, `renderCodeBlockComponent`
  - `src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts` — `isSafeExternalHref`, `ParsedFileLinkTarget`, `parseFileLinkTarget`, `parseInlineCodeFileRef`, `renderExternalLinkAnchor`, `renderFileLinkPill`
  - `src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts` — `MarkdownBlock`, `MarkdownCalloutKind`, `MarkdownInlineNode`, `MarkdownListItem`, `MarkdownTableAlignment`, `parseInlineMarkdown`, `parseMarkdownBlocks`
  - `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` — `createStreamingMarkdownController`, `MarkdownRenderContext`, `renderInlineNodes`, `renderMarkdownBlock`, `StreamingMarkdownController`
  - `src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts` — `createStreamingOutputNormalizer`, `NormalizedStreamChunk`, `normalizeRawJsonResponse`, `splitEmbeddedThoughts`, `SplitEmbeddedThoughtsResult`, `StreamingOutputNormalizer`, `stripAnsiCodes`
  - `src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts` — `createReadFilesGroup`, `isGroupableReadToolCall`, `ReadFilesGroupController`
  - `src/ui/sidePanel/components/harnessOutput/client/reasoningComponent.ts` — `createReasoningBlock`, `ReasoningBlockController`
  - `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts` — `renderResponseFooter`, `ResponseFooterOptions`
<!-- AUTO:DEPS:END -->
