---
source: src/stateStore/context/index.ts
runtime: extension-host
layer: state
domain: context
tier: minimal
status: active
stability: public-api
summary: Barrel export for unified context reference types, formatting helpers, and ContextStore.
keywords: [context, barrel, context-store, context-types, re-export]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - BaseContextReference
  - ChatMessageRole
  - ContextAttachmentCandidate
  - ContextNavigationTarget
  - ContextReference
  - ContextReferenceKind
  - ContextSearchCandidate
  - ContextTrigger
  - FileContextReference
  - FolderContextReference
  - ImageContextMimeType
  - ImageContextReference
  - InlineMentionSpan
  - LinesContextReference
  - extractSnippetPreview
  - formatLineRange
  - formatMentionToken
  - getContextDedupeKey
  - getFileBaseName
  - normalizePathForKey
  - ContextStore
  - NewContextReference
depends_on:
  - src/stateStore/context/contextStore.ts
  - src/stateStore/context/contextTypes.ts
used_by_count: 11
used_by:
  - src/harness/harnessTypes.ts
  - src/harness/promptContextTranslator.ts
  - src/stateStore/messageStore.ts
  - src/ui/sidePanel/context/contextMessageHandler.ts
  - src/ui/sidePanel/context/contextNavigator.ts
  - src/ui/sidePanel/context/contextSearchService.ts
  - src/ui/sidePanel/context/metadataResolver.ts
  - src/ui/sidePanel/context/workspaceIndex.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
  - src/ui/sidePanel/index.ts
doc_hash: 86791294a9d2
---

# `src/stateStore/context/index.ts`

## Purpose
Re-exports all unified context reference types, browser-safe formatting/deduplication helpers, and the session-scoped `ContextStore` from a single extension-host entry point.
- **Out of scope:** Context type/helper implementations (`src/stateStore/context/contextTypes.ts`) and store mutation logic (`src/stateStore/context/contextStore.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/stateStore/context/contextTypes.ts`: `BaseContextReference`, `ChatMessageRole`, `ContextAttachmentCandidate`, `ContextNavigationTarget`, `ContextReference`, `ContextReferenceKind`, `ContextSearchCandidate`, `ContextTrigger`, `FileContextReference`, `FolderContextReference`, `ImageContextMimeType`, `ImageContextReference`, `InlineMentionSpan`, `LinesContextReference`, `extractSnippetPreview`, `formatLineRange`, `formatMentionToken`, `getContextDedupeKey`, `getFileBaseName`, `normalizePathForKey`
- From `src/stateStore/context/contextStore.ts`: `ContextStore`, `NewContextReference`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/stateStore/context/contextStore.ts` — `ContextStore`, `NewContextReference`
  - `src/stateStore/context/contextTypes.ts` — `BaseContextReference`, `ChatMessageRole`, `ContextAttachmentCandidate`, `ContextNavigationTarget`, `ContextReference`, `ContextReferenceKind`, `ContextSearchCandidate`, `ContextTrigger` *(+12 more)*
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- **Runtime boundary:** Because this barrel re-exports `ContextStore` (which imports Node `crypto`), webview scripts must import types and pure helpers directly from `src/stateStore/context/contextTypes.ts` rather than from this barrel.
