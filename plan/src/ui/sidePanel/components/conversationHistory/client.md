---
source: src/ui/sidePanel/components/conversationHistory/client.ts
runtime: webview
layer: webview-ui
domain: side-panel-host
tier: standard
status: active
stability: internal
summary: Browser-bundled entry point for Conversation History wiring topBar tab events, host IPC sync, Pinned filter persistence, keyboard navigation, and 60s relative time refresh.
keywords: [conversation-history, webview-ui, keyboard-nav, undo-toast, pinned-filter]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports: []
depends_on:
  - src/constants.ts
  - src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts
  - src/ui/sidePanel/components/conversationHistory/client/state.ts
  - src/ui/sidePanel/components/conversationHistory/config.ts
  - src/ui/sidePanel/components/shared/client/vscodeApi.ts
  - src/ui/sidePanel/components/shared/client/webviewState.ts
used_by_count: 0
used_by: []
doc_hash: d205624049e5
---

# `src/ui/sidePanel/components/conversationHistory/client.ts`

## Purpose
Hydrates `#conversation-history-view` in the side panel webview, reacting to `hk-topbar-tab-change` and host IPC (`conversationListSync`, `conversationStatusUpdate`, `conversationRenamed`, `conversationDeleted`), persisting `pinnedOnly` in `ZolariWebviewStateV1`, and handling `ArrowUp`/`ArrowDown`/`Escape` navigation with focus restoration.

## Public Contract & References
<!-- AUTO:REFS:START -->
_No TypeScript exports._
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `TOP_BAR_ITEM_IDS`
  - `src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts` — `renderConversationHistory`
  - `src/ui/sidePanel/components/conversationHistory/client/state.ts` — `createConversationHistoryState`
  - `src/ui/sidePanel/components/conversationHistory/config.ts` — `ConversationHistoryConfig`, `ConversationHistoryExtensionToWebviewMessage`, `ConversationHistoryWebviewToExtensionMessage`, `DEFAULT_CONVERSATION_HISTORY_CONFIG`
  - `src/ui/sidePanel/components/shared/client/vscodeApi.ts` — `getVsCodeApi`
  - `src/ui/sidePanel/components/shared/client/webviewState.ts` — `patchWebviewStateSlice`, `readWebviewState`
<!-- AUTO:DEPS:END -->
