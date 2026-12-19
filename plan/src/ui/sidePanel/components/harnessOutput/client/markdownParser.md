---
source: src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts
runtime: webview
layer: util
domain: side-panel
tier: standard
status: active
stability: internal
summary: Zero-dependency streaming-safe Markdown block and inline AST parser supporting headings, nested lists, task lists, unclosed code fences, GFM tables, callouts, and links.
keywords: [markdown-parser, ast, streaming-markdown, gfm-tables, callouts, nested-lists, webview]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - MarkdownCalloutKind
  - MarkdownTableAlignment
  - MarkdownInlineNode
  - MarkdownListItem
  - MarkdownBlock
  - parseInlineMarkdown
  - parseMarkdownBlocks
depends_on: []
used_by_count: 5
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts
  - src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts
doc_hash: 8d1061168e6b
---

# `src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts`

## Purpose
Parses full or partially streamed assistant Markdown output into structured block and inline AST nodes with zero runtime dependencies.
- **Out of scope:** DOM element creation (`markdownRenderer.ts`), file URI resolution (`fileLinkComponent.ts`), and syntax highlighting (`codeBlockComponent.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `parseMarkdownBlocks(markdown)`: Normalizes line endings and splits text into top-level `MarkdownBlock` nodes (`heading`, `paragraph`, `code`, `hr`, `blockquote` with optional GitHub alert `callout`, safe HTML `<details>`/`<summary>` accordions, `list` with nested sub-lists and task checkboxes, and `table` with column alignments). Every block retains its raw `source` slice so the incremental renderer can diff and freeze completed blocks during streaming. Unclosed fenced code blocks emit `closed: false` instead of leaking raw backticks.
- `parseInlineMarkdown(text, depth?)`: Recursively parses backslash escapes, single/multi-backtick inline code spans, Markdown `[label](url)` links (with balanced parentheses and nested formatting in labels), bare `http://`/`https://`/`file:///`/`vscode://file/` autolinks, `***bold italic***`, `**bold**`/`__bold__`, `~~strikethrough~~`, `*italic*`/word-boundary `_italic_`, and line breaks (`\n`, `<br>`, `<br/>`) with bounded recursion (`MAX_INLINE_DEPTH = 8`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `MarkdownCalloutKind` | type | `src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts` |
| `MarkdownTableAlignment` | type | _local / re-exported_ |
| `MarkdownInlineNode` | type | `src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts`, `src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts`, `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` |
| `MarkdownListItem` | interface | _local / re-exported_ |
| `MarkdownBlock` | type | `src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts`, `src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts`, `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` |
| `parseInlineMarkdown` | `(text: string, depth?) -> MarkdownInlineNode[]` | _entry point / internal_ |
| `parseMarkdownBlocks` | `(markdown: string) -> MarkdownBlock[]` | `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` (`renderNow()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- **Bounded recursion:** Both block (`MAX_BLOCK_DEPTH = 6`) and inline (`MAX_INLINE_DEPTH = 8`) parsers bound nesting depth to stay resilient against pathological model output.
- **Word-boundary underscores:** `_` and `__` emphasis only trigger at non-alphanumeric boundaries so snake_case identifiers like `process_instance_id` are never corrupted.
