---
source: src/stateStore/conversationTitle.ts
runtime: shared
layer: util
domain: state
tier: standard
status: active
stability: public-api
summary: Browser-safe conversation title sanitization, validation, auto-derivation, UTF-16 surrogate-safe slicing, and QuickPick Codicon escaping.
keywords: [conversations, title, sanitization, bidi, unicode, surrogate-pairs, quickpick]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - DEFAULT_THREAD_TITLE
  - MAX_CONVERSATION_TITLE_LENGTH
  - MAX_DERIVED_TITLE_LENGTH
  - truncateCodePoints
  - sanitizeConversationTitle
  - validateConversationTitle
  - deriveTitleFromMessage
  - safeSliceCodeUnits
  - escapeQuickPickCodicons
depends_on: []
used_by_count: 5
used_by:
  - src/extension.ts
  - src/stateStore/conversationStore.ts
  - src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/conversationSearchService.ts
doc_hash: 8a502be2e720
---

# `src/stateStore/conversationTitle.ts`

## Purpose
Centralizes browser-safe conversation title normalization, validation, auto-derivation from first user prompts, UTF-16 surrogate-pair-safe slicing, and QuickPick Codicon escaping so both extension-host stores/commands and webview inline editors apply identical rules.
- **Out of scope:** Persisting titles (`src/stateStore/conversationStore.ts`) or rendering rename inputs (`src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `DEFAULT_THREAD_TITLE` (`'New chat'`), `MAX_CONVERSATION_TITLE_LENGTH` (`120`), `MAX_DERIVED_TITLE_LENGTH` (`60`).
- `sanitizeConversationTitle(raw)`: Replaces `\r`/`\n`/`\t` with spaces, strips C0/C1 control characters, zero-width chars (`\u200B-\u200F`, `\uFEFF`), and BiDi overrides/isolates (`\u202A-\u202E`, `\u2066-\u2069`), collapses whitespace, trims, and truncates safely by Unicode code points.
- `validateConversationTitle(raw)`: Returns an error string when cleaned input is empty or exceeds 120 Unicode code points, or `undefined` when valid.
- `deriveTitleFromMessage(text)`: Sanitizes and truncates to 60 code points with `…` (falling back to `DEFAULT_THREAD_TITLE`).
- `safeSliceCodeUnits(text, start, end)`: Adjusts UTF-16 code-unit slice boundaries off surrogate-pair midpoints so search snippets never contain lone surrogates.
- `escapeQuickPickCodicons(text)`: Escapes `$(` to `\$(` so untrusted conversation titles/snippets cannot inject VS Code Codicons into QuickPick rows.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `DEFAULT_THREAD_TITLE` | const | `src/stateStore/conversationStore.ts` |
| `MAX_CONVERSATION_TITLE_LENGTH` | const | `src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts`, `src/ui/sidePanel/conversationMessageHandler.ts` |
| `MAX_DERIVED_TITLE_LENGTH` | const | _local / re-exported_ |
| `truncateCodePoints` | `(text: string, maxCodePoints: number) -> string` | _entry point / internal_ |
| `sanitizeConversationTitle` | `(raw: string) -> string` | `src/stateStore/conversationStore.ts` (`ConversationStore.createThread()`, `ConversationStore.renameThread()`, `ConversationStore.updateThreadMetadata()`); `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleExecuteLocalSlashCommand()`, `ConversationMessageHandler.handleRenameConversation()`) |
| `validateConversationTitle` | `(raw: string) -> string \| undefined` | `src/ui/sidePanel/components/conversationHistory/client/listRenderer.ts` (`buildInlineRenameBox()`, `commit()`); `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleRequestRenameConversation()`) |
| `deriveTitleFromMessage` | `(text: string) -> string` | `src/stateStore/conversationStore.ts` (`ConversationStore.updateMetadataFromMessages()`) |
| `safeSliceCodeUnits` | `(text: string, start: number, end: number) -> { text: string; start: number; end: number }` | `src/ui/sidePanel/conversationSearchService.ts` (`extractMatchSnippet()`) |
| `escapeQuickPickCodicons` | `(text: string) -> string` | `src/extension.ts` (`toQuickPickItem()`); `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleRequestRenameConversation()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- Must stay free of `vscode` and Node-only imports so both extension host and webview bundles can import it directly.
