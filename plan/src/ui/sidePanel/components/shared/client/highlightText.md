---
source: src/ui/sidePanel/components/shared/client/highlightText.ts
runtime: webview
layer: shared-utils
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: XSS-safe DOM helper appending plain text nodes interleaved with `<mark class="hk-search-highlight">` spans from UTF-16 highlight ranges.
keywords: [webview, search, highlight, xss-safe, dom]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - appendHighlightedText
depends_on: []
type_depends_on:
  - src/stateStore/conversationSearchTypes.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts
doc_hash: 79403bf9bfe7
---

# `src/ui/sidePanel/components/shared/client/highlightText.ts`

## Purpose
Renders highlighted search matches in conversation titles and message snippets using `document.createTextNode` and `<mark class="hk-search-highlight">` elements exclusively (zero `innerHTML`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `appendHighlightedText` | `(parent: HTMLElement, text: string, ranges: readonly HighlightRange[]) -> void` | `src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts` (`buildConversationRow()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/stateStore/conversationSearchTypes.ts` — `HighlightRange`
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- Must remain under `components/shared/client/` so host `tsconfig.json` excludes it while `tsconfig.webview.json` includes it.
