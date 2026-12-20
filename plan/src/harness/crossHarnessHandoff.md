---
source: src/harness/crossHarnessHandoff.ts
runtime: extension-host
layer: util
domain: harness
tier: minimal
status: active
stability: public-api
summary: Backward-compatible wrapper delegating legacy cross-harness handoff digest calls to buildConversationHistoryPayload.
keywords: [cross-harness-handoff, compatibility-wrapper, harness-switch]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - MAX_HANDOFF_DIGEST_BYTES
  - HandoffSynthesisInput
  - buildCrossHarnessHandoffDigest
depends_on:
  - src/harness/conversationHistoryTransfer.ts
type_depends_on:
  - src/harness/harnessTypes.ts
  - src/stateStore/messageStore.ts
used_by_count: 1
used_by:
  - src/harness/index.ts
doc_hash: fde58ee3fd94
---

# `src/harness/crossHarnessHandoff.ts`

## Purpose
Backward-compatible facade retaining `MAX_HANDOFF_DIGEST_BYTES` and `buildCrossHarnessHandoffDigest()` while delegating to `buildConversationHistoryPayload()` in `src/harness/conversationHistoryTransfer.ts`.

## Public Contract & References
### Behaviour & Side Effects
- `buildCrossHarnessHandoffDigest(input)`: Filters substantive messages via `extractSubstantiveMessages()` and delegates to `buildConversationHistoryPayload({ mode: 'full', ... })`, converting optional `maxBytes` into a token budget.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `MAX_HANDOFF_DIGEST_BYTES` | const | _local / re-exported_ |
| `HandoffSynthesisInput` | interface | _local / re-exported_ |
| `buildCrossHarnessHandoffDigest` | `(input: HandoffSynthesisInput) -> string` | _entry point / internal_ |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/harness/conversationHistoryTransfer.ts` — `buildConversationHistoryPayload`, `extractSubstantiveMessages`
- **Internal type-only dependencies:**
  - `src/harness/harnessTypes.ts` — `HarnessId`
  - `src/stateStore/messageStore.ts` — `ChatMessage`
<!-- AUTO:DEPS:END -->
