---
source: src/ui/sidePanel/conversationSearchService.ts
runtime: extension-host
layer: service
domain: side-panel
tier: standard
status: active
stability: public-api
summary: Deterministic multi-term weighted conversation search scorer, facet filter, lazy original-case snippet extractor, and Unicode case-folding-safe highlight range builder.
keywords: [conversations, search, ranking, snippets, highlights, unicode]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - MAX_SEARCH_RESULTS
  - SearchSnippetLoader
  - ConversationSearchContext
  - mergeHighlightRanges
  - computeHighlightRanges
  - extractMatchSnippet
  - ConversationSearchService
depends_on:
  - src/stateStore/conversationTitle.ts
type_depends_on:
  - src/stateStore/conversationSearchIndex.ts
  - src/stateStore/conversationSearchTypes.ts
  - src/stateStore/messageTypes.ts
used_by_count: 3
used_by:
  - src/extension.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 8eaeb6625b60
---

# `src/ui/sidePanel/conversationSearchService.ts`

## Purpose
Executes ranked workspace conversation searches across `ConversationSearchIndex` documents for both the History panel inline search bar and the `Zolari.searchConversations` Command Palette QuickPick.
- **Out of scope:** Index lifecycle/caching (`src/stateStore/conversationSearchIndex.ts`) and DOM highlight rendering (`src/ui/sidePanel/components/shared/client/highlightText.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `ConversationSearchService.search(rawQuery, filters?, ctx?)`: Applies scope/pinned/harness/dateRange/excluded filters, multi-term AND semantics (capped at 8 terms, 256-char query), deterministic weighted scoring (title exact/prefix/substring/all-terms/subsequence > user/assistant body > harness/model metadata > referenced file > pinned boost), skips body scan for 1-char queries, caps returned hits at `MAX_SEARCH_RESULTS` (50), and lazily reads original-case transcripts for up to 20 top body-matched hits.
- `computeHighlightRanges(originalText, lowerQuery, terms)` & `extractMatchSnippet(...)`: Maps lowercased offsets back to original UTF-16 code-unit indices (handling Unicode case-folding length drift like Turkish `İ` -> `i\u0307`) and slices snippets safely via `safeSliceCodeUnits()`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `MAX_SEARCH_RESULTS` | const | _local / re-exported_ |
| `SearchSnippetLoader` | interface | _local / re-exported_ |
| `ConversationSearchContext` | interface | _local / re-exported_ |
| `mergeHighlightRanges` | `(ranges: readonly HighlightRange[]) -> HighlightRange[]` | _entry point / internal_ |
| `computeHighlightRanges` | `(originalText: string, lowerQuery: string, terms: readonly string[]) -> HighlightRange[]` | _entry point / internal_ |
| `extractMatchSnippet` | `(messageId, role, originalText, lowerQuery, terms) -> ConversationSearchSnippet` | _entry point / internal_ |
| `ConversationSearchService` | class | `src/ui/sidePanel/conversationMessageHandler.ts`; `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider`, `ZolariSidePanelProvider.constructor()`, `ZolariSidePanelProvider.getConversationSearchService()`) |
| `.constructor` | `(index: ConversationSearchIndex, snippetLoader?: SearchSnippetLoader)` | *constructed via `ConversationSearchService`* |
| `.search` | `(rawQuery: string, filters?: ConversationSearchFilters, ctx?: ConversationSearchContext) -> Promise<ConversationSearchResponse>` | `src/extension.ts` (`runSearch()`); `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleSearchConversations()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/stateStore/conversationTitle.ts` — `safeSliceCodeUnits`
- **Internal type-only dependencies:**
  - `src/stateStore/conversationSearchIndex.ts` — `ConversationSearchIndex`, `IndexedConversationDoc`, `IndexedMessageEntry`
  - `src/stateStore/conversationSearchTypes.ts` — `ConversationSearchFilters`, `ConversationSearchHit`, `ConversationSearchResponse`, `ConversationSearchSnippet`, `HighlightRange`
  - `src/stateStore/messageTypes.ts` — `ChatMessage`
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- Uses plain `String.prototype.indexOf` and linear subsequence scans (never constructs `new RegExp(userQuery)`), eliminating ReDoS risk.
