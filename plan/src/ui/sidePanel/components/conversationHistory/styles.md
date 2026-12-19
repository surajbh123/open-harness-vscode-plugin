---
source: src/ui/sidePanel/components/conversationHistory/styles.ts
companion_sources:
  - src/ui/sidePanel/components/conversationHistory/styles.css
runtime: extension-host
layer: style
domain: side-panel-host
tier: minimal
status: active
stability: internal
summary: Emits the stylesheet link tag for the bundled Conversation History CSS tailored for narrow sidebars and VS Code themes.
keywords: [webview-uri, theme-variables, conversation-history, reduced-motion]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getConversationHistoryStyles
depends_on: []
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/conversationHistory/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: d042d804d353
---

# `src/ui/sidePanel/components/conversationHistory/styles.ts`

## Purpose
Loads `dist/webview/conversationHistory/styles.css` via `webview.asWebviewUri`, providing responsive 300–450 px layout styling, hover/focus-within action overlays, High-Contrast borders, and `prefers-reduced-motion` support.

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getConversationHistoryStyles` | `(webview: vscode.Webview, extensionUri: vscode.Uri) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->
