---
source: src/ui/sidePanel/components/bookmarks/client/formatters.ts
runtime: webview
layer: util
domain: bookmarks
tier: standard
status: active
stability: internal
summary: Pure formatting helpers and CSP-safe DOM syntax highlighter for Bookmarks cards and the Code Preview Pane.
keywords: [bookmarks, formatters, syntax-highlighting, line-range, csp-safe, dom-fragment]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getFileBaseName
  - formatLineRange
  - getSnippetSummary
  - buildHighlightedCodeFragment
depends_on: []
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/bookmarks/client/listRenderer.ts
  - src/ui/sidePanel/components/bookmarks/client/previewPane.ts
doc_hash: 52982d1a0a47
---

# `src/ui/sidePanel/components/bookmarks/client/formatters.ts`

## Purpose
Provides pure string formatting utilities and a lightweight CSP-safe DOM syntax highlighter for Bookmarks list rows and the Full Mode Code Preview Pane.
- **Out of scope:** DOM layout rendering (`listRenderer.ts`, `previewPane.ts`) and token color styling (`src/ui/sidePanel/components/bookmarks/styles/preview.css`).

## Public Contract & References
### Behaviour & Side Effects
- `getFileBaseName(filePath)`: Splits on both `/` and `\` and returns the trailing path segment, falling back to `filePath` when the trailing segment is empty.
- `formatLineRange(startLine, endLine)`: Formats 1-based inclusive bounds as `L{n}` for single lines or `L{start}-{end}` for multi-line ranges.
- `getSnippetSummary(lines)`: Returns the first non-empty trimmed line, or `'(empty lines)'` if all lines are blank.
- `buildHighlightedCodeFragment(line)`: Tokenizes comments, quoted/template strings, common JS/TS/Python/Gradle keywords, and numeric literals into a `DocumentFragment` of text nodes and `<span class="hk-tok-*">` elements without using `innerHTML`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getFileBaseName` | `(filePath: string) -> string` | `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts` (`buildCategoryCard()`, `buildFullBookmarkRow()`, `buildSplitBookmarkRow()`, `buildTrashCard()`); `src/ui/sidePanel/components/bookmarks/client/previewPane.ts` (`render()`) |
| `formatLineRange` | `(startLine: number, endLine: number) -> string` | `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts` (`buildFullBookmarkRow()`, `buildSplitBookmarkRow()`, `buildTrashCard()`); `src/ui/sidePanel/components/bookmarks/client/previewPane.ts` (`render()`) |
| `getSnippetSummary` | `(lines: readonly string[]) -> string` | `src/ui/sidePanel/components/bookmarks/client/listRenderer.ts` (`buildFullBookmarkRow()`, `buildSplitBookmarkRow()`, `buildTrashCard()`) |
| `buildHighlightedCodeFragment` | `(line: string) -> DocumentFragment` | `src/ui/sidePanel/components/bookmarks/client/previewPane.ts` (`renderCodeBlock()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

- **Browser DOM API:** `buildHighlightedCodeFragment` calls `document.createDocumentFragment()`, `document.createTextNode()`, and `document.createElement('span')`.

## Security
- **Webview hardening:** `buildHighlightedCodeFragment` populates every token strictly via `document.createTextNode` and `span.textContent` (never `innerHTML`), preventing XSS injection from arbitrary workspace code lines under strict webview CSP.

## Invariants & Gotchas
- **Runtime boundary:** Pure webview helper; never import `vscode` or Node APIs.
- **Empty-line height preservation:** When `line` is empty, `buildHighlightedCodeFragment` appends a single space text node (`' '`) so blank code lines retain normal line height in the preview grid.
- **Global regex reset:** `TOKEN_PATTERN` is a module-scoped `/g` `RegExp`; `TOKEN_PATTERN.lastIndex = 0` must always be reset at the start of `buildHighlightedCodeFragment` before iterating matches.

## Change Coupling
- **Companion assets:** Emitted token classes (`.hk-tok-comment`, `.hk-tok-string`, `.hk-tok-keyword`, `.hk-tok-number`) must match `src/ui/sidePanel/components/bookmarks/styles/preview.css`.
- **Code siblings:** Used by `listRenderer.ts` and `previewPane.ts`.
