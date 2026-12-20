---
source: src/ui/sidePanel/components/harnessOutput/client/index.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: minimal
status: active
stability: internal
summary: Browser barrel re-exporting harnessOutput Markdown parser, streaming renderer, code block, file link, reasoning, grouped read-files, and modular response footer/export/metrics components.
keywords: [harness-output, barrel, markdown, streaming, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - createDefaultBlockRendererRegistry
  - BlockRendererFn
  - BlockRendererHelpers
  - BlockRendererRegistry
  - createCommandGroup
  - isGroupableCommandToolCall
  - CommandGroupController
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
  - renderResponseExportActions
  - ResponseExportOptions
  - renderResponseFooter
  - ResponseFooterOptions
  - formatCompactTokens
  - formatDurationMs
  - formatShortTime
  - renderResponseMetrics
  - ResponseMetricsData
  - ResponseMetricsElements
depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts
  - src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/commandGroupComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts
  - src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts
  - src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts
  - src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/reasoningComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts
used_by_count: 3
used_by:
  - src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts
  - src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts
doc_hash: 8676b2ca3297
---

# `src/ui/sidePanel/components/harnessOutput/client/index.ts`

## Purpose
Central browser-bundle barrel exposing all `harnessOutput` webview UI components for consumption by `assistantTurnRenderer.ts` and future side-panel views.

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts`: `createDefaultBlockRendererRegistry`, `BlockRendererFn`, `BlockRendererHelpers`, `BlockRendererRegistry`
- From `src/ui/sidePanel/components/harnessOutput/client/commandGroupComponent.ts`: `createCommandGroup`, `isGroupableCommandToolCall`, `CommandGroupController`
- From `src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts`: `copyTextToClipboard`, `renderCodeBlockComponent`
- From `src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts`: `isSafeExternalHref`, `parseFileLinkTarget`, `parseInlineCodeFileRef`, `renderExternalLinkAnchor`, `renderFileLinkPill`, `ParsedFileLinkTarget`
- From `src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts`: `parseInlineMarkdown`, `parseMarkdownBlocks`, `MarkdownBlock`, `MarkdownCalloutKind`, `MarkdownInlineNode`, `MarkdownListItem`, `MarkdownTableAlignment`
- From `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts`: `createStreamingMarkdownController`, `renderInlineNodes`, `renderMarkdownBlock`, `MarkdownRenderContext`, `StreamingMarkdownController`
- From `src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts`: `createStreamingOutputNormalizer`, `normalizeRawJsonResponse`, `splitEmbeddedThoughts`, `stripAnsiCodes`, `NormalizedStreamChunk`, `SplitEmbeddedThoughtsResult`, `StreamingOutputNormalizer`
- From `src/ui/sidePanel/components/harnessOutput/client/reasoningComponent.ts`: `createReasoningBlock`, `ReasoningBlockController`
- From `src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts`: `createReadFilesGroup`, `isGroupableReadToolCall`, `ReadFilesGroupController`
- From `src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts`: `renderResponseExportActions`, `ResponseExportOptions`
- From `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts`: `renderResponseFooter`, `ResponseFooterOptions`
- From `src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts`: `formatCompactTokens`, `formatDurationMs`, `formatShortTime`, `renderResponseMetrics`, `ResponseMetricsData`, `ResponseMetricsElements`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts` — `BlockRendererFn`, `BlockRendererHelpers`, `BlockRendererRegistry`, `createDefaultBlockRendererRegistry`
  - `src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts` — `copyTextToClipboard`, `renderCodeBlockComponent`
  - `src/ui/sidePanel/components/harnessOutput/client/commandGroupComponent.ts` — `CommandGroupController`, `createCommandGroup`, `isGroupableCommandToolCall`
  - `src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts` — `isSafeExternalHref`, `ParsedFileLinkTarget`, `parseFileLinkTarget`, `parseInlineCodeFileRef`, `renderExternalLinkAnchor`, `renderFileLinkPill`
  - `src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts` — `MarkdownBlock`, `MarkdownCalloutKind`, `MarkdownInlineNode`, `MarkdownListItem`, `MarkdownTableAlignment`, `parseInlineMarkdown`, `parseMarkdownBlocks`
  - `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` — `createStreamingMarkdownController`, `MarkdownRenderContext`, `renderInlineNodes`, `renderMarkdownBlock`, `StreamingMarkdownController`
  - `src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts` — `createStreamingOutputNormalizer`, `NormalizedStreamChunk`, `normalizeRawJsonResponse`, `splitEmbeddedThoughts`, `SplitEmbeddedThoughtsResult`, `StreamingOutputNormalizer`, `stripAnsiCodes`
  - `src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts` — `createReadFilesGroup`, `isGroupableReadToolCall`, `ReadFilesGroupController`
  - `src/ui/sidePanel/components/harnessOutput/client/reasoningComponent.ts` — `createReasoningBlock`, `ReasoningBlockController`
  - `src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts` — `renderResponseExportActions`, `ResponseExportOptions`
  - `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts` — `renderResponseFooter`, `ResponseFooterOptions`
  - `src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts` — `formatCompactTokens`, `formatDurationMs`, `formatShortTime`, `renderResponseMetrics`, `ResponseMetricsData`, `ResponseMetricsElements`
<!-- AUTO:DEPS:END -->
