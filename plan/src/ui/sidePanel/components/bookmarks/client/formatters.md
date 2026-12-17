# `src/ui/sidePanel/components/bookmarks/client/formatters.ts`

## Purpose
Pure formatting and CSP-safe syntax highlighting helpers for the Bookmarks webview client.

## Exports
- `getFileBaseName(filePath: string): string` — extracts the filename from a Windows or POSIX file path.
- `formatLineRange(startLine: number, endLine: number): string` — formats 1-based ranges as `L{n}` or `L{start}-{end}`.
- `getSnippetSummary(lines: readonly string[]): string` — returns the first non-empty trimmed line (or `'(empty lines)'`) for compact bookmark cards.
- `buildHighlightedCodeFragment(line: string): DocumentFragment` — tokenizes comments, strings, common keywords, and numbers into safe DOM `<span>` nodes using `textContent` (no `innerHTML`) for the Code Preview Pane.
