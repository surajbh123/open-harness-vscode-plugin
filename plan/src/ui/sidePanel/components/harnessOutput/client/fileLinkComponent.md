---
source: src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Parses file:///, vscode://file/, workspace-relative links, and inline path:line code citations into compact clickable File Link Pills with line-range badges, plus safe external HTTP(S) link anchors.
keywords: [file-link, file-uri, line-range, external-url, navigation, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ParsedFileLinkTarget
  - isSafeExternalHref
  - parseFileLinkTarget
  - parseInlineCodeFileRef
  - renderFileLinkPill
  - renderExternalLinkAnchor
depends_on:
  - src/stateStore/context/contextTypes.ts
type_depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 3
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts
  - src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts
doc_hash: 30bb85b6e9af
---

# `src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts`

## Purpose
Transforms verbose `file:///` URIs (such as `file:///s:/.../SuccessService.java#L23-L35`) and relative workspace file paths inside Markdown responses into compact clickable File Link Pills that jump directly to the file and line range in VS Code, and routes HTTP(S) web links safely to the host via `openExternalUrl`.

## Public Contract & References
### Behaviour & Side Effects
- `isSafeExternalHref(href)`: Returns `true` only for `http://` and `https://` URLs.
- `parseFileLinkTarget(rawHref)`: Extracts `#Lstart-Lend` / `#Lline` / `:start-end` line ranges, safely percent-decodes `file:///` (Windows drive-letter, POSIX, and UNC), `vscode://file/` / `vscode-insiders://file/`, or workspace-relative file paths, and rejects unsafe schemes (`javascript:`, `command:`, `mailto:`).
- `parseInlineCodeFileRef(codeText)`: Detects inline code citations such as `src/app/Foo.ts:42-50` or `SuccessService.java:23` (ignoring URLs, whitespace, and non-file expressions) so Claude/Codex/Copilot inline file references also become clickable pills.
- `renderFileLinkPill(target, rawLabelText, icons, vscode)`: Renders `.hk-md-file-pill` with file icon, concise basename or custom label, non-duplicate `Lstart-end` range badge, full-path tooltip, and click handler posting `openContextItem`.
- `renderExternalLinkAnchor(href, children, renderInlines, icons, vscode)`: Renders `.hk-md-link` (`href="#"`) that posts `openExternalUrl` without navigating the webview frame.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ParsedFileLinkTarget` | interface | _local / re-exported_ |
| `isSafeExternalHref` | `(href: string) -> boolean` | `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` (`renderInlineNodes()`) |
| `parseFileLinkTarget` | `(rawHref: string) -> ParsedFileLinkTarget \| null` | `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` (`renderInlineNodes()`); `src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts` (`extractReadTarget()`) |
| `parseInlineCodeFileRef` | `(codeText: string) -> ParsedFileLinkTarget \| null` | `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` (`renderInlineNodes()`) |
| `renderFileLinkPill` | `(target, rawLabelText, icons, vscode) -> HTMLButtonElement` | `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` (`renderInlineNodes()`) |
| `renderExternalLinkAnchor` | `(href, children, renderInlines, icons, vscode) -> HTMLAnchorElement` | `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts` (`renderInlineNodes()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `formatLineRange`, `getFileBaseName`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/markdownParser.ts` — `MarkdownInlineNode`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->

## Security
- Blocks non-HTTP(S) schemes from external link rendering and never assigns untrusted URLs directly to navigating anchors.
