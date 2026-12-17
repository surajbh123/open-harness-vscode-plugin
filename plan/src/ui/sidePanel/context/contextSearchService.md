# `src/ui/sidePanel/context/contextSearchService.ts`

## Purpose
Executes trigger-scoped autocomplete searches (`@`, `@F:`, `@@`) and returns ranked, grouped candidates (`folders`, `files`, `lines`) for the floating mention picker.

## Exports
- `ContextSearchResult`: `{ folders, files, lines }`
- `ContextSearchDeps`: `{ workspaceIndex, contextStore, bookmarkStore? }`
- `searchContext(trigger: ContextTrigger, rawQuery: string, deps: ContextSearchDeps): Promise<ContextSearchResult>`:
  - `'@'`: searches whole-IDE workspace **files only** (`files` populated; `folders` and `lines` empty), ranked by exact/prefix/substring/subsequence match.
  - `'@F:'`: searches workspace **folders only** (`folders` populated; `files` and `lines` empty), ranked by match score and shallowest depth.
  - `'@@'`: returns items currently in `ContextStore` grouped into `folders`, `files`, and `lines`, plus non-duplicate secondary suggestions from the active editor's selection and `BookmarkStore`.
