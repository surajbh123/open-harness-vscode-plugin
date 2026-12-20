---
source: src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Renders fenced Markdown code blocks with language headers, streaming indicator, Word Wrap toggle, 1-click Copy with clipboard fallback, and CSP-safe DOM syntax/diff highlighting.
keywords: [code-block, syntax-highlighting, diff-highlighting, clipboard, word-wrap, csp-safe]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - copyTextToClipboard
  - renderCodeBlockComponent
depends_on: []
type_depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts
used_by_count: 6
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts
  - src/ui/sidePanel/components/harnessOutput/client/commandGroupComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts
  - src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts
doc_hash: 7a05c7251e6a
---

# `src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts`

## Purpose
Provides the fenced code block card component and shared clipboard copy helper for harness Markdown output, using pure DOM syntax and diff highlighting compatible with the webview's strict CSP.

## Public Contract & References
### Behaviour & Side Effects
- `copyTextToClipboard(text)`: Writes `text` using `navigator.clipboard.writeText`, falling back to a temporary offscreen `<textarea>` + `document.execCommand('copy')` when clipboard focus permissions fail.
- `renderCodeBlockComponent(block, icons)`: Builds `.hk-md-codeblock` with formatted language header (plus `Streaming…` pill while `!block.closed`), interactive `Wrap` toggle, `Copy` button with 1.6 s `Copied` checkmark feedback, and syntax-highlighted (`hk-md-tok-*`) or diff-tinted (`hk-md-diff-line--add/del/hunk`) `<pre><code>` lines.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `copyTextToClipboard` | `(text: string) -> Promise<boolean>` | `src/ui/sidePanel/components/harnessOutput/client/commandGroupComponent.ts` (`render()`); `src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts` (`renderResponseExportActions()`); `src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts` (`populateDetails()`); `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts` (`renderToolCallCard()`) |
| `renderCodeBlockComponent` | `(block: CodeBlockNode, icons: Readonly<Record<string, string>>) -> HTMLDivElement` | `src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts` (`createDefaultBlockRendererRegistry()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts` — `MarkdownBlock`
<!-- AUTO:DEPS:END -->
