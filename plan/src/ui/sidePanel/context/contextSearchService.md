---
source: src/ui/sidePanel/context/contextSearchService.ts
runtime: extension-host
layer: service
domain: context
tier: standard
status: active
stability: public-api
summary: Searches, scores, and groups workspace files (@), folders (@F:), and attached context (@@) for the mention picker.
keywords: [context-search, mention-picker, fuzzy-ranking, workspace-files, context]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ContextSearchResult
  - ContextSearchDeps
  - searchContext
depends_on:
  - src/stateStore/context/index.ts
  - src/ui/sidePanel/context/workspaceIndex.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/context/contextMessageHandler.ts
  - src/ui/sidePanel/context/index.ts
doc_hash: 8d3d22dc1392
---

# `src/ui/sidePanel/context/contextSearchService.ts`

## Purpose
Executes `@` (workspace files), `@F:` (workspace folders), and `@@` (attached context from `ContextStore`) queries, returning ranked and grouped candidates for the floating mention picker.
- **Out of scope:** Workspace file/folder discovery and caching (`src/ui/sidePanel/context/workspaceIndex.ts`), attachment metadata resolution (`src/ui/sidePanel/context/metadataResolver.ts`), and webview mention picker rendering (`src/ui/sidePanel/components/promptInput/*`).

## Data Flow
`contextMessageHandler (searchContext)` --> `searchContext(trigger, rawQuery, deps)` --> `WorkspaceIndex.getSnapshot()` / `ContextStore.getItems()` --> `ContextSearchResult ({ folders, files, lines })`

## Public Contract & References
### Behaviour & Side Effects
- `searchContext(trigger, rawQuery, deps)`: Normalizes `rawQuery` (`trim().toLowerCase()`) and dispatches by `trigger`:
  - `'@'`: Scores all indexed workspace files with `scoreMatch`, sorts by score descending -> shorter `relativePath` -> lexicographical `relativePath`, truncates to `12`, and flags `alreadyAttached` via `contextStore.hasKey`.
  - `'@F:'`: Scores all indexed workspace folders with `scoreMatch`, sorts by score descending -> shallower `depth` -> lexicographical `relativePath`, truncates to `12`, and flags `alreadyAttached`.
  - `'@@'`: Collects only attached `ContextStore` items (preserving store order; does not pull unattached bookmarks or active editor selections), filtering each candidate by case-insensitive substring match across `displayName`, `relativePath`, `subtitle`, and `snippetPreview`, and caps each section (`folders`, `files`, `lines`) at `12`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ContextSearchResult` | interface | _local / re-exported_ |
| `ContextSearchDeps` | interface | _local / re-exported_ |
| `searchContext` | `(trigger: ContextTrigger, rawQuery: string, deps: ContextSearchDeps) -> Promise<ContextSearchResult>` | `src/ui/sidePanel/context/contextMessageHandler.ts` (`handleContextWebviewMessage()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/stateStore/context/index.ts` — `ContextReference`, `ContextSearchCandidate`, `ContextStore`, `ContextTrigger`, `formatLineRange`, `getContextDedupeKey`
  - `src/ui/sidePanel/context/workspaceIndex.ts` — `WorkspaceIndex`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Read-only queries against injected `WorkspaceIndex` and `ContextStore`.

## Performance & Async Behaviour
- Caps output at `MAX_RESULTS_PER_SECTION = 12` per section (`folders`, `files`, `lines`) to keep webview DOM rendering and postMessage payloads compact.
- `@` and `@F:` match against pre-lowercased fields on the cached `WorkspaceIndexSnapshot`; `@@` runs purely in memory without disk I/O.

## Invariants & Gotchas
- **Scoring hierarchy (`scoreMatch`):** Empty query returns `1`; exact displayName = `100`, displayName prefix = `80`, displayName substring = `60`, relativePath substring = `40`, relativePath ordered subsequence (e.g. `sp` -> `sidePanel`) = `20`, no match = `0`.
- **Attached-only `@@` scope:** `@@` queries exclusively against `ContextStore.getItems()` so unattached bookmarks or editor selections never appear as context mentions until explicitly attached.
- **Image references bucketed under `lines` in `@@`:** `ContextSearchResult` has only `folders`, `files`, and `lines` arrays; attached `image` references are converted with `kind: 'image'` and `badge: 'Image'` and pushed into `lines` (the `else` branch).
- **No workspace scan on `@@`:** `@@` does not invoke `workspaceIndex.getSnapshot()`, keeping attached-context queries instant even on cold start.

## Change Coupling
- **Code siblings:** Must stay aligned with `ContextTrigger`, `ContextSearchCandidate`, `ContextReference`, and `getContextDedupeKey` in `src/stateStore/context`, `ContextSearchResult` consumers in `src/ui/sidePanel/context/contextMessageHandler.ts`, and the mention picker UI in `src/ui/sidePanel/components/promptInput/*`. Re-exported via `src/ui/sidePanel/context/index.ts`.
