---
source: src/stateStore/conversationSearchTypes.ts
runtime: shared
layer: shared-types
domain: state
tier: minimal
status: active
stability: public-api
summary: Browser-safe TypeScript contracts for conversation search filters, ranked hits, contextual snippets, and UTF-16 highlight ranges.
keywords: [conversations, search, highlights, snippets, shared-types]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - HighlightRange
  - ConversationSearchDateRange
  - ConversationSearchFilters
  - ConversationSearchSnippet
  - ConversationSearchHit
  - ConversationSearchResponse
depends_on: []
used_by_count: 8
used_by:
  - src/extension.ts
  - src/ui/sidePanel/components/conversationHistory/client.ts
  - src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts
  - src/ui/sidePanel/components/conversationHistory/client/state.ts
  - src/ui/sidePanel/components/conversationHistory/config.ts
  - src/ui/sidePanel/components/shared/client/highlightText.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/conversationSearchService.ts
doc_hash: e150ae52a5a6
---

# `src/stateStore/conversationSearchTypes.ts`

## Purpose
Defines browser-safe data contracts shared between the extension-host search service (`ConversationSearchService`), History webview IPC (`conversationHistory/config.ts`), and XSS-safe highlight renderer (`highlightText.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `HighlightRange` | interface | `src/ui/sidePanel/components/shared/client/highlightText.ts`, `src/ui/sidePanel/conversationSearchService.ts` |
| `ConversationSearchDateRange` | type | _local / re-exported_ |
| `ConversationSearchFilters` | interface | `src/ui/sidePanel/components/conversationHistory/config.ts`, `src/ui/sidePanel/conversationMessageHandler.ts`, `src/ui/sidePanel/conversationSearchService.ts` |
| `ConversationSearchSnippet` | interface | `src/ui/sidePanel/conversationSearchService.ts` |
| `ConversationSearchHit` | interface | `src/extension.ts`, `src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts`, `src/ui/sidePanel/components/conversationHistory/client/state.ts`, `src/ui/sidePanel/components/conversationHistory/config.ts`, `src/ui/sidePanel/conversationSearchService.ts` |
| `ConversationSearchResponse` | interface | `src/ui/sidePanel/conversationSearchService.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- Must stay free of `vscode` and Node-only imports.
