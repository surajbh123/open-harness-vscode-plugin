---
source: src/ui/sidePanel/components/conversationHistory/script.ts
runtime: extension-host
layer: webview-host
domain: side-panel-host
tier: minimal
status: active
stability: internal
summary: Generates nonce-protected bootstrap and bundle script tags to hydrate the Conversation History webview client.
keywords: [csp-nonce, webview-uri, bootstrap, conversation-history]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - getConversationHistoryScript
depends_on:
  - src/ui/sidePanel/components/conversationHistory/config.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/conversationHistory/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 26a6c05e469f
---

# `src/ui/sidePanel/components/conversationHistory/script.ts`

## Purpose
Emits the inline bootstrap config script and `dist/webview/conversationHistory/client.js` loader with CSP nonce protection and safe JSON escaping.

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `getConversationHistoryScript` | `(webview, extensionUri, nonce, initialConfig?) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getHtmlForWebview()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/conversationHistory/config.ts` — `ConversationHistoryConfig`, `DEFAULT_CONVERSATION_HISTORY_CONFIG`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->
