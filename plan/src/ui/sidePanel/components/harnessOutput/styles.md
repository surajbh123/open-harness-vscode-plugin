---
source: src/ui/sidePanel/components/harnessOutput/styles.ts
companion_sources:
  - src/ui/sidePanel/components/harnessOutput/styles.css
  - src/ui/sidePanel/components/harnessOutput/styles/markdown.css
  - src/ui/sidePanel/components/harnessOutput/styles/codeBlock.css
  - src/ui/sidePanel/components/harnessOutput/styles/fileLink.css
  - src/ui/sidePanel/components/harnessOutput/styles/reasoning.css
  - src/ui/sidePanel/components/harnessOutput/styles/responseFooter.css
  - src/ui/sidePanel/components/harnessOutput/styles/readFilesGroup.css
  - src/ui/sidePanel/components/harnessOutput/styles/commandGroup.css
runtime: extension-host
layer: style
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Emits the webview stylesheet link tag for the bundled harnessOutput CSS entrypoint and its six Markdown/turn-output partials.
keywords: [harness-output, styles, css, markdown, code-block, file-link, reasoning, read-files, webview-uri]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getHarnessOutputStyles
depends_on: []
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/harnessOutput/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 4def8229fdeb
---

# `src/ui/sidePanel/components/harnessOutput/styles.ts`

## Purpose
Generates the `<link rel="stylesheet">` tag loading the `esbuild`-bundled `dist/webview/harnessOutput/styles.css` stylesheet via `webview.asWebviewUri`.

## Companion Stylesheets (`styles.css` -> `styles/*`)
- `styles.css`: Entry stylesheet importing the six modular partials below for bundling by `esbuild.js`.
- `styles/markdown.css`: Scannable VS Code-themed Markdown typography (`.hk-md-root`, section-divided `h2`/`h3` headings, paragraphs, borderless monospace inline code, hairline-separated top-level list rows, nested lists, task checkboxes, horizontal rules, blockquotes, GitHub alert callouts, scrollable GFM tables, safe `<details>` accordions, and `.hk-md-fallback` blocks).
- `styles/codeBlock.css`: Fenced code block cards (`.hk-md-codeblock`, language header, streaming state, Wrap/Copy buttons, CSP-safe syntax token colors, and diff `+`/`-`/`@@` line highlighting).
- `styles/fileLink.css`: Borderless inline clickable monospace file links (`.hk-md-file-pill` with file icon, hover underline, and line-range badge) and external HTTP(S) link anchors (`.hk-md-link`).
- `styles/reasoning.css`: Upgraded collapsible Reasoning/Thinking accordion (`.hk-reasoning`, rotating chevron, live thinking pulse, collapsed preview snippet, and Markdown body).
- `styles/responseFooter.css`: Completed assistant turn footer bar (`.hk-response-footer`, `.hk-response-footer-bar`, export action buttons, clickable `.hk-response-metrics-toggle` telemetry pills, expandable `.hk-response-details` stats grid), user message export footer (`.hk-user-message-footer`), and sticky floating Jump-to-Bottom button (`.hk-scroll-bottom-btn`).
- `styles/readFilesGroup.css`: Consolidated Read Files section (`.hk-read-group`, compact single-file `.hk-read-single-row`, unified rounded `.hk-read-group--multi` container with right-aligned status header, hairline-divided monospace `.hk-read-file-*` rows, and eye `View` links).
- `styles/commandGroup.css`: Grouped collapsible Commands accordion (`.hk-cmd-group`, header with status & chevron, monospace `$` `.hk-cmd-row` rows, inline `Output` toggle & copy icon buttons, and expandable `.hk-cmd-row-drawer`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getHarnessOutputStyles` | `(webview: vscode.Webview, extensionUri: vscode.Uri) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

## Change Coupling
- **Build bundle:** `esbuild.js` must include `src/ui/sidePanel/components/harnessOutput/styles.css` in `webviewCtx.entryPoints`, and `src/ui/sidePanel/sidePanelProvider.ts` injects `getHarnessOutputStyles()` into the webview `<head>`.
