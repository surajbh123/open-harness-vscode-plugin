---
source: src/harness/conversationHistoryTransfer.ts
runtime: extension-host
layer: util
domain: harness
tier: standard
status: active
stability: public-api
summary: Complete-history transfer serializer, watermark sync planner, model context-window budgeter, and CSPRNG-boundary XML envelope builder for mid-conversation model and harness switching.
keywords: [history-transfer, watermark, prefix-hash, context-window, compaction, csprng-nonce, harness-switch]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - HistorySyncMode
  - HistoryCompactionTier
  - HistoryCompactionTierIndex
  - HistoryAttachedLineSnippet
  - HistoryAttachedImageRef
  - HistoryToolSummary
  - HistoryTurnEntry
  - ConversationHistoryPayload
  - SessionWatermarkState
  - HistorySyncPlanInput
  - HistorySyncPlan
  - BuildConversationHistoryInput
  - ModelContextWindowCandidate
  - compactionTierToIndex
  - estimateTextTokens
  - resolveModelContextWindowTokens
  - computeHistoryBudgetTokens
  - extractSubstantiveMessages
  - verifyPrefixIntegrity
  - computeHistorySyncPlan
  - generateCollisionSafeNonce
  - buildConversationHistoryPayload
depends_on:
  - src/stateStore/conversationSerializer.ts
  - src/utils/security/secretRedactor.ts
type_depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/stateStore/messageTypes.ts
  - src/stateStore/storage/storageTypes.ts
used_by_count: 12
used_by:
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/adapters/agyStreamJsonAdapter.ts
  - src/harness/adapters/claudeStreamJsonAdapter.ts
  - src/harness/adapters/codexAppServerAdapter.ts
  - src/harness/adapters/cursorStreamJsonAdapter.ts
  - src/harness/adapters/gooseStreamJsonAdapter.ts
  - src/harness/adapters/vscodeLmAdapter.ts
  - src/harness/crossHarnessHandoff.ts
  - src/harness/harnessSessionManager.ts
  - src/harness/harnessTypes.ts
doc_hash: 807883baffd6
---

# `src/harness/conversationHistoryTransfer.ts`

## Purpose
Provides the pure-Node complete-history transfer engine used whenever a conversation switches harnesses, switches models across a session respawn, or reloads/evicts a stateless or unresumed session. Eliminates the legacy 16 KB digest cap by delivering 100% verbatim prior conversation history (user prompts, attached context, attributed assistant responses, cancelled/interrupted/Arena turns, tool summaries, and active plans) whenever it fits the target model's context window, falling back through 4 progressive compaction tiers only on genuine context-window overflow.

## Public Contract & References
### Behaviour & Side Effects
- `extractSubstantiveMessages(messages, excludeMessageIds?)`: Filters out `role: 'system'` dividers, explicitly excluded IDs (such as the brand-new user turn being sent), streaming placeholders, and empty error-only bubbles while preserving `completed`, `cancelled`, `interrupted`, and Arena Mode turns.
- `verifyPrefixIntegrity(priorMessages, record)`: Verifies that `priorMessages` starts with the exact intact prefix recorded in `PersistedHarnessSession` using `syncedUpToMessageId`, `syncedMessageCount`, and post-sanitization `computePrefixHash`.
- `computeHistorySyncPlan(input)`: Declaratively chooses `'none'`, `'delta'` (when opted in with confirmed session ID and intact prefix), or `'full'` complete history transfer.
- `resolveModelContextWindowTokens(modelId?, models?)` & `computeHistoryBudgetTokens(modelMaxTokens, currentTurnText, currentContextBytes?)`: Resolves target model input limits from server-advertised `maxInputTokens` or known model-family defaults (128k–1M) and reserves headroom for the current turn, framing, and output.
- `generateCollisionSafeNonce(corpus)`: Generates a per-envelope CSPRNG boundary nonce (`zolari_<16hex>`) guaranteed absent from the serialized corpus to prevent XML delimiter breakout.
- `buildConversationHistoryPayload(input)`: Redacts secrets and runs 4-tier progressive fit (`verbatim` → `tool_outputs_compacted` → `attachments_compacted` → `oldest_turns_summarized`), emitting a CSPRNG-fenced `<conversation_history>` or `<conversation_sync_delta>` XML envelope with `<tool_result ... trust="untrusted_external_data">` framing.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `HistorySyncMode` | type | _local / re-exported_ |
| `HistoryCompactionTier` | type | `src/harness/harnessTypes.ts` |
| `HistoryCompactionTierIndex` | type | `src/harness/harnessTypes.ts` |
| `HistoryAttachedLineSnippet` | interface | _local / re-exported_ |
| `HistoryAttachedImageRef` | interface | _local / re-exported_ |
| `HistoryToolSummary` | interface | _local / re-exported_ |
| `HistoryTurnEntry` | interface | _local / re-exported_ |
| `ConversationHistoryPayload` | interface | `src/harness/harnessSessionManager.ts`, `src/harness/harnessTypes.ts` |
| `SessionWatermarkState` | interface | _local / re-exported_ |
| `HistorySyncPlanInput` | interface | _local / re-exported_ |
| `HistorySyncPlan` | interface | _local / re-exported_ |
| `BuildConversationHistoryInput` | interface | _local / re-exported_ |
| `ModelContextWindowCandidate` | interface | _local / re-exported_ |
| `compactionTierToIndex` | `(tier: HistoryCompactionTier) -> HistoryCompactionTierIndex` | _entry point / internal_ |
| `estimateTextTokens` | `(text: string) -> number` | _entry point / internal_ |
| `resolveModelContextWindowTokens` | `(modelId?: string, models?: readonly ModelContextWindowCandidate[]) -> number` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`) |
| `computeHistoryBudgetTokens` | `(modelMaxTokens: number, currentTurnText: string, currentContextBytes?) -> number` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`) |
| `extractSubstantiveMessages` | `(messages: readonly ChatMessage[], excludeMessageIds?: ReadonlySet<string>) -> ChatMessage[]` | `src/harness/crossHarnessHandoff.ts` (`buildCrossHarnessHandoffDigest()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.handleAdapterEvent()`, `HarnessSessionManager.performEnsureSession()`, `HarnessSessionManager.sendPrompt()`) |
| `verifyPrefixIntegrity` | `(priorMessages: readonly ChatMessage[], record?: ...) -> boolean` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `computeHistorySyncPlan` | `(input: HistorySyncPlanInput) -> HistorySyncPlan` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`) |
| `generateCollisionSafeNonce` | `(corpus: string) -> string` | `src/harness/promptContextTranslator.ts` (`translateToXmlEnvelope()`) |
| `buildConversationHistoryPayload` | `(input: BuildConversationHistoryInput) -> ConversationHistoryPayload` | `src/harness/crossHarnessHandoff.ts` (`buildCrossHarnessHandoffDigest()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/stateStore/conversationSerializer.ts` — `computePrefixHash`, `formatToolPayloadPreview`, `isSubstantiveMessage`, `stripAnsi`, `truncateUtf8`
  - `src/utils/security/secretRedactor.ts` — `redactSecrets`
- **Internal type-only dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ContextReference`
  - `src/stateStore/messageTypes.ts` — `ChatMessage`, `PlanStepRecord`
  - `src/stateStore/storage/storageTypes.ts` — `PersistedHarnessSession`
- **External packages:** `crypto`
<!-- AUTO:DEPS:END -->

- **Runtime boundary:** Pure Node module with zero `vscode` imports so unit tests can import it directly and `src/stateStore/` never imports `src/harness/`.

## Security
- **Prompt-injection defense:** Wraps every turn, snippet, and tool result in per-envelope CSPRNG nonce tags (`<turn_${nonce}>`, `<tool_result_${nonce} trust="untrusted_external_data">`) with an explicit non-executable transcript preamble.
- **Secret redaction:** Runs `redactSecrets()` across all serialized turn prose, attached line snippets, tool summaries, and error messages before building the envelope.
