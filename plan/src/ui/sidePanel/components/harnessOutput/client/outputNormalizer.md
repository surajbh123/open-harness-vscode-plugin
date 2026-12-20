---
source: src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts
runtime: webview
layer: util
domain: side-panel
tier: standard
status: active
stability: internal
summary: Streaming and batch harness output normalizer that strips ANSI escape codes, extracts embedded think/thinking/thought tags, and formats standalone JSON responses.
keywords: [output-normalizer, think-tags, ansi-strip, raw-json, streaming, multi-harness]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - NormalizedStreamChunk
  - SplitEmbeddedThoughtsResult
  - StreamingOutputNormalizer
  - stripAnsiCodes
  - normalizeRawJsonResponse
  - createStreamingOutputNormalizer
  - splitEmbeddedThoughts
depends_on: []
used_by_count: 5
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/commandGroupComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts
doc_hash: 376c2dd77eab
---

# `src/ui/sidePanel/components/harnessOutput/client/outputNormalizer.ts`

## Purpose
Normalizes format differences emitted by heterogeneous agent harnesses and models inside streamed or persisted assistant text (ANSI escape sequences, inline `<think>`/`<thinking>`/`<thought>` tags, and standalone JSON payloads) before Markdown parsing and rendering.

## Public Contract & References
### Behaviour & Side Effects
- `stripAnsiCodes(text)`: Removes CSI, OSC, and 2-byte terminal ANSI escape sequences.
- `normalizeRawJsonResponse(text)`: Detects finalized responses consisting solely of a valid JSON object or array and pretty-prints them inside a ` ```json ` fenced code block.
- `createStreamingOutputNormalizer()`: Returns a stateful `StreamingOutputNormalizer` (`push(delta)`, `flush()`) that strips ANSI codes, buffers partial tag prefixes across streaming chunk boundaries (e.g. `<thi` + `nk>`), ignores tags inside fenced code blocks, and splits embedded `<think>` / `<thinking>` / `<thought>` content into `thoughtDelta` while routing prose to `textDelta`.
- `splitEmbeddedThoughts(rawText)`: Batch helper running the normalizer to split persisted assistant messages consistently on hydration and finalization.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `NormalizedStreamChunk` | interface | _local / re-exported_ |
| `SplitEmbeddedThoughtsResult` | interface | _local / re-exported_ |
| `StreamingOutputNormalizer` | interface | `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` |
| `stripAnsiCodes` | `(text: string) -> string` | `src/ui/sidePanel/components/harnessOutput/client/commandGroupComponent.ts` (`render()`); `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` (`appendDelta()`, `finalize()`, `setText()`); `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` (`renderToolCallCard()`) |
| `normalizeRawJsonResponse` | `(text: string) -> string` | `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` (`finalize()`, `setText()`) |
| `createStreamingOutputNormalizer` | `() -> StreamingOutputNormalizer` | `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` (`getOrCreateStreamNormalizer()`) |
| `splitEmbeddedThoughts` | `(rawText: string) -> SplitEmbeddedThoughtsResult` | `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` (`finalizeAssistantTurnElement()`, `renderAssistantTurnElement()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->
