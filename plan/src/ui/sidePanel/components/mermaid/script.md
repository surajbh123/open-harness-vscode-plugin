---
source: src/ui/sidePanel/components/mermaid/script.ts
runtime: extension-host
layer: webview-host
domain: side-panel
tier: standard
status: active
stability: public-api
summary: Emits a nonce-protected bootstrap script exposing the local mermaid.min.js webview URI and CSP nonce for lazy on-demand loading.
keywords: [mermaid, bootstrap, webview-script, csp-nonce, lazy-load]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getMermaidScript
depends_on: []
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/mermaid/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 3d338839be07
---

# `src/ui/sidePanel/components/mermaid/script.ts`

## Purpose
Emits an inline nonce-protected `<script>` assigning `window.__hkMermaidBootstrap = { mermaidScriptUri, nonce }` so the browser-side `mermaidRenderer` can lazy-load `dist/webview/mermaid/mermaid.min.js` only when a Mermaid diagram is actually rendered.

## Public Contract & References
### Behaviour & Side Effects
- `getMermaidScript(webview, extensionUri, nonce)`: Converts `dist/webview/mermaid/mermaid.min.js` via `webview.asWebviewUri`, escapes `<` via `\u003c` before JSON interpolation, and emits the nonce-tagged inline bootstrap `<script>`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getMermaidScript` | `(webview: vscode.Webview, extensionUri: vscode.Uri, nonce: string) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->
