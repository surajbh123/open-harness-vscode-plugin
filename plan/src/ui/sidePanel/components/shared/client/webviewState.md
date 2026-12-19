---
source: src/ui/sidePanel/components/shared/client/webviewState.ts
runtime: webview
layer: shared-utils
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Namespaced `ZolariWebviewStateV1` slice patcher and 20-thread LRU composer draft store for VS Code webview state.
keywords: [webview-state, drafts, lru, slice-patching, shared-client]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ThreadComposerDraft
  - PromptInputWebviewStateSlice
  - ConversationHistoryWebviewStateSlice
  - ZolariWebviewStateV1
  - WebviewStateSliceKey
  - readWebviewState
  - patchWebviewStateSlice
  - saveConversationDraft
  - readConversationDraft
depends_on: []
type_depends_on:
  - src/ui/sidePanel/components/shared/client/vscodeApi.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/conversationHistory/client.ts
  - src/ui/sidePanel/components/promptInput/client.ts
doc_hash: 02260ee9e534
---

# `src/ui/sidePanel/components/shared/client/webviewState.ts`

## Purpose
Manages VS Code's single per-webview `vscode.getState()` / `vscode.setState()` slot using a versioned, component-namespaced envelope (`ZolariWebviewStateV1`) so independent IIFE bundles (`promptInput`, `conversationHistory`) can patch their own slices without clobbering sibling state, plus an LRU-bounded (max 20) per-conversation composer draft helper.
- **Out of scope:** Durable disk persistence of conversation transcripts (`src/stateStore/conversationStore.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ThreadComposerDraft` | interface | _local / re-exported_ |
| `PromptInputWebviewStateSlice` | interface | _local / re-exported_ |
| `ConversationHistoryWebviewStateSlice` | interface | _local / re-exported_ |
| `ZolariWebviewStateV1` | interface | _local / re-exported_ |
| `WebviewStateSliceKey` | type | _local / re-exported_ |
| `readWebviewState` | `(vscode: VsCodeWebviewApi<unknown, unknown>) -> ZolariWebviewStateV1` | `src/ui/sidePanel/components/conversationHistory/client.ts`; `src/ui/sidePanel/components/promptInput/client.ts` |
| `patchWebviewStateSlice` | `(vscode: VsCodeWebviewApi<unknown, unknown>, sliceKey: K, updater: ...) -> ZolariWebviewStateV1` | `src/ui/sidePanel/components/conversationHistory/client.ts` |
| `saveConversationDraft` | `(vscode: VsCodeWebviewApi<unknown, unknown>, conversationId: string, text: string) -> void` | `src/ui/sidePanel/components/promptInput/client.ts` |
| `readConversationDraft` | `(vscode: VsCodeWebviewApi<unknown, unknown>, conversationId: string) -> string` | _entry point / internal_ |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/shared/client/vscodeApi.ts` — `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- **Always patch via `patchWebviewStateSlice`:** Never call `vscode.setState(...)` directly with a flat object from individual components.
- **Draft LRU cap:** `saveConversationDraft()` prunes `draftsByConversationId` to the 20 most recently updated conversations.
