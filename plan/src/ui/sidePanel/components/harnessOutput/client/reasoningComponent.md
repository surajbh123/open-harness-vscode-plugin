---
source: src/ui/sidePanel/components/harnessOutput/client/reasoningComponent.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Collapsible assistant Reasoning/Thinking accordion with live pulse, elapsed thinking timer, collapsed preview snippet, and rendered Markdown body.
keywords: [reasoning, thinking-accordion, streaming-thoughts, markdown, timer, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ReasoningBlockController
  - createReasoningBlock
depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
doc_hash: 8e6187c79833
---

# `src/ui/sidePanel/components/harnessOutput/client/reasoningComponent.ts`

## Purpose
Renders harness thinking/reasoning streams inside an expandable `<details class="hk-reasoning">` accordion with rich Markdown formatting, live thinking feedback, elapsed duration (`Thought for Xs`), and respect for manual user expand/collapse toggles.

## Public Contract & References
### Behaviour & Side Effects
- `createReasoningBlock(context)`: Returns a `ReasoningBlockController` exposing `element`, `appendDelta(delta)` (activates pulsing `Thinking…` state, records start timestamp, streams Markdown, updates collapsed single-line preview), `setComplete(isLiveTurn?)` (finalizes Markdown, replaces label with `Thought for Xs`, auto-collapses unless user toggled manually), and `setHydratedText(text, thinkingDurationMs?)` (renders persisted thoughts without entering thinking state, restoring `Thought for Xs` when `thinkingDurationMs > 0`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ReasoningBlockController` | interface | `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` |
| `createReasoningBlock` | `(context: MarkdownRenderContext) -> ReasoningBlockController` | `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` (`getOrCreateReasoningController()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` — `createStreamingMarkdownController`, `MarkdownRenderContext`, `StreamingMarkdownController`
<!-- AUTO:DEPS:END -->
