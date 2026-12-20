---
source: src/stateStore/conversationSerializer.ts
runtime: extension-host
layer: state
domain: state
tier: standard
status: active
stability: public-api
summary: Pure-Node serialization, sanitization, v1-to-v2 migration, crash recovery normalization, and prefix hashing for conversation transcripts and indexes.
keywords: [conversations, serializer, migration, crash-recovery, redaction, prefix-hash]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ParsedConversationIndex
  - ParsedConversationTranscript
  - CrashRecoveryResult
  - isSubstantiveMessage
  - stripAnsi
  - truncateUtf8
  - formatToolPayloadPreview
  - hydrateChatMessage
  - normalizeRecoveredMessages
  - sanitizeMessageForDisk
  - computePrefixHash
  - buildLastMessagePreview
  - parseConversationIndex
  - parseConversationTranscript
depends_on:
  - src/constants.ts
  - src/stateStore/storage/pathSecurity.ts
  - src/utils/security/secretRedactor.ts
type_depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/stateStore/lineStore.ts
  - src/stateStore/messageTypes.ts
  - src/stateStore/storage/storageTypes.ts
used_by_count: 6
used_by:
  - src/harness/conversationHistoryTransfer.ts
  - src/harness/harnessSessionManager.ts
  - src/stateStore/conversationSearchIndex.ts
  - src/stateStore/conversationStore.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
doc_hash: b99b0b36d24d
---

# `src/stateStore/conversationSerializer.ts`

## Purpose
Provides pure-Node, VS Code-free serialization, defensive hydration, v1-to-v2 schema migration, crash recovery normalization (`'streaming' -> 'interrupted'`), secret redaction, payload bounding, and deterministic prefix hashing for persisted conversation indexes and transcripts.
- **Out of scope:** Disk I/O, locking, and thread lifecycle state management (`src/stateStore/conversationStore.ts`, `src/stateStore/storage/workspaceStorageService.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `isSubstantiveMessage(message)`: Returns `true` for `'user'` and `'assistant'` messages and `false` for `'system'` dividers.
- `stripAnsi(input)` / `truncateUtf8(input, maxBytes, suffix?)` / `formatToolPayloadPreview(payload, maxBytes?)`: Strips ANSI escape sequences, redacts secrets via `redactSecrets()`, and bounds UTF-8 byte length safely without splitting multi-byte code points.
- `hydrateChatMessage(raw)`: Defensively validates untrusted JSON into a `ChatMessage`, preserving `role: 'system'`, `systemEvent`, `sentPrompt`, `status: 'interrupted'`, and pasted-file `FileContextReference` metadata (`source`, `attachmentRelPath`, `byteLength`, `sha256`), migrating legacy `toolCall.input`/`output` into bounded previews, and dropping malformed nested elements rather than failing the entire transcript.
- `normalizeRecoveredMessages(messages, fallbackTimestamp?)`: Transitions any crash-orphaned `status: 'streaming'` message loaded from disk to `status: 'interrupted'` (`interruptedReason: 'extension_host_restarted'`), marks `'pending'`/`'running'` tool calls `'failed'`, and records a user-visible interruption message.
- `sanitizeMessageForDisk(message)`: Deep-clones a `ChatMessage`, redacts secrets in prose, `sentPrompt` (capped at `MAX_DIFF_PERSIST_BYTES` / 512 KiB), thoughts, errors, diffs, tool previews, and line selections, strips ephemeral `dataUrlPreview`/`webviewUri` from `ImageContextReference`, omits raw unbounded `ToolCallRecord.input`/`output`, and enforces `MAX_TOOL_PREVIEW_PERSIST_BYTES` (16 KiB) and `MAX_DIFF_PERSIST_BYTES` (512 KiB).
- `computePrefixHash(messages, upToMessageId?)`: Computes a 16-hex SHA-256 fingerprint over canonical post-sanitization `(id, role, normalizeLf(text), status)` tuples up to the optional watermark message ID.
- `buildLastMessagePreview(messages, maxChars?)`: Builds a collapsed single-line redacted preview from the latest substantive message (ignoring `'system'` dividers).
- `parseConversationIndex(raw, fallbackActiveId?)` / `parseConversationTranscript(raw, conversationId, workspaceRootsHash?)`: Migrates legacy v1 bare arrays and validates v2 envelopes, flagging future `schemaVersion > 2` payloads as `readOnlyNewerSchema`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ParsedConversationIndex` | type | _local / re-exported_ |
| `ParsedConversationTranscript` | type | _local / re-exported_ |
| `CrashRecoveryResult` | interface | _local / re-exported_ |
| `isSubstantiveMessage` | `(message: Pick<ChatMessage, 'role'>) -> boolean` | `src/harness/conversationHistoryTransfer.ts` (`extractSubstantiveMessages()`); `src/stateStore/conversationSearchIndex.ts` (`collectReferencedFiles()`, `ConversationSearchIndex.buildDocFromMessages()`); `src/stateStore/conversationStore.ts` (`ConversationStore.loadThreadMessagesFromDisk()`, `ConversationStore.updateMetadataFromMessages()`); `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleCreateConversation()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.activateConversation()`, `HarnessMessageHandler.emitOrCollapseSwitchDivider()`) |
| `stripAnsi` | `(input: string) -> string` | `src/harness/conversationHistoryTransfer.ts` (`toHistoryTurnEntry()`) |
| `truncateUtf8` | `(input: string, maxBytes: number, suffix?) -> string` | `src/harness/conversationHistoryTransfer.ts` (`buildOlderTurnsSummary()`, `toHistoryTurnEntry()`) |
| `formatToolPayloadPreview` | `(payload: unknown, maxBytes?: number) -> string \| undefined` | `src/harness/conversationHistoryTransfer.ts` (`toHistoryTurnEntry()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.handleAdapterEvent()`) |
| `hydrateChatMessage` | `(raw: unknown) -> ChatMessage \| undefined` | _entry point / internal_ |
| `normalizeRecoveredMessages` | `(messages: readonly ChatMessage[], fallbackTimestamp?: number) -> CrashRecoveryResult` | `src/stateStore/conversationStore.ts` (`ConversationStore.loadThreadMessagesFromDisk()`) |
| `sanitizeMessageForDisk` | `(message: ChatMessage) -> ChatMessage` | `src/stateStore/conversationStore.ts` (`ConversationStore.scheduleThreadPersist()`) |
| `computePrefixHash` | `(messages: readonly ChatMessage[], upToMessageId?: string) -> string` | `src/harness/conversationHistoryTransfer.ts` (`verifyPrefixIntegrity()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.handleAdapterEvent()`) |
| `buildLastMessagePreview` | `(messages: readonly ChatMessage[], maxChars?) -> string \| undefined` | `src/stateStore/conversationStore.ts` (`ConversationStore.loadThreadMessagesFromDisk()`, `ConversationStore.updateMetadataFromMessages()`) |
| `parseConversationIndex` | `(raw: unknown, fallbackActiveId?: string) -> ParsedConversationIndex` | `src/stateStore/conversationStore.ts` (`ConversationStore.performInitialize()`, `ConversationStore.readDiskIndex()`) |
| `parseConversationTranscript` | `(raw: unknown, conversationId: string, workspaceRootsHash?) -> ParsedConversationTranscript` | `src/stateStore/conversationStore.ts` (`ConversationStore.loadThreadMessagesFromDisk()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `WORKSPACE_STORAGE`
  - `src/stateStore/storage/pathSecurity.ts` — `isValidConversationId`
  - `src/utils/security/secretRedactor.ts` — `redactSecrets`
- **Internal type-only dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ChatMessageRole`, `ContextReference`, `ImageContextMimeType`, `ImageContextReference`, `InlineMentionSpan`
  - `src/stateStore/lineStore.ts` — `SelectedLineChunk`
  - `src/stateStore/messageTypes.ts` — `ArenaMessageMeta`, `ChatMessage`, `ChatMessageStatus`, `ChatSystemEvent`, `MessageUsageRecord`, `PlanStepRecord`, `PromptOptionValue`, `ToolCallDiff` *(+4 more)*
  - `src/stateStore/storage/storageTypes.ts` — `ConversationThreadMetadataV2`, `ConversationTitleSource`, `PersistedConversationIndexV2`, `PersistedConversationTranscriptV2`, `PersistedHarnessSession`
- **External packages:** `crypto`
<!-- AUTO:DEPS:END -->

- **Runtime boundary:** Pure Node (`crypto` only; zero `vscode` imports) so unit tests exercise serialization and migration directly without launching an extension host.

## Error Handling
- **Throws:** Never throws on malformed JSON records; returns `{ ok: false, reason }` or `undefined` so `ConversationStore` can trigger `.bak` recovery or corruption quarantine.

## Invariants & Gotchas
- **System dividers never coerced:** `hydrateChatMessage()` explicitly allowlists `'system'` and preserves `systemEvent` so switch dividers never turn into user bubbles.
- **Image attachment hygiene:** `sanitizeMessageForDisk()` strips `dataUrlPreview` and `webviewUri` unconditionally before writing JSON.
