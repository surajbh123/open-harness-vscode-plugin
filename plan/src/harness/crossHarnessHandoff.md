---
source: src/harness/crossHarnessHandoff.ts
runtime: extension-host
layer: util
domain: harness
tier: standard
status: active
stability: public-api
summary: Synthesizes a bounded (~16 KB) deterministic handoff_context XML digest preserving active plan steps, referenced artifacts, and newest turns when switching harnesses mid-thread.
keywords: [cross-harness-handoff, xml-digest, context-budget, plan-preservation, harness-switch]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - MAX_HANDOFF_DIGEST_BYTES
  - HandoffSynthesisInput
  - buildCrossHarnessHandoffDigest
depends_on: []
type_depends_on:
  - src/harness/harnessTypes.ts
  - src/stateStore/messageStore.ts
used_by_count: 2
used_by:
  - src/harness/harnessSessionManager.ts
  - src/harness/index.ts
doc_hash: 797650e2ff53
---

# `src/harness/crossHarnessHandoff.ts`

## Purpose
Synthesizes a deterministic, byte-bounded (`~16 KB` default) `<handoff_context>` XML digest from prior Zolari conversation messages when switching agent harnesses mid-thread (e.g., Claude -> Codex -> Antigravity), preserving the latest active plan, deduplicated workspace/bookmark references, and the freshest conversation turns.
- **Out of scope:** Detecting mid-thread switches and injecting the digest onto the wire turn (`src/harness/harnessSessionManager.ts`), and single-turn attached context translation (`src/harness/promptContextTranslator.ts`).

## Data Flow
`ConversationThread.messages` + `{ fromHarnessId, toHarnessId, maxBytes? }` --> `buildCrossHarnessHandoffDigest()` --> extract latest `planSteps` + deduplicate `attachedContext`/`references` (max 40) + reverse-pack `<turn>` blocks within UTF-8 byte budget --> `"<handoff_context ...>...</handoff_context>"`

## Public Contract & References
### Behaviour & Side Effects
- `MAX_HANDOFF_DIGEST_BYTES`: Default UTF-8 byte ceiling (`16_384` bytes / 16 KB).
- `buildCrossHarnessHandoffDigest(input)`: Pure, synchronous function that:
  - Filters out whitespace-only messages and returns `''` if none remain.
  - Emits `<handoff_context from="..." to="...">` with a static `<summary>` tag.
  - Includes `<active_plan>` from the most recent message containing non-empty `planSteps`.
  - Includes `<referenced_files>` with up to `40` deduplicated artifacts collected across `attachedContext` and `references` (formatting `lines` items as `<relativePath>:L<start>-<end>` plus optional `(<note>)`).
  - Walks backward from the newest message to pack `<turn role="...">` blocks within `Math.max(512, maxBytes - staticBytes)` UTF-8 bytes, truncating individual turns to `1800` chars (assistant) or `1200` chars (user/other) with a trailing `…`, and always retaining at least the newest non-empty turn even if it exceeds `remainingBudget`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `MAX_HANDOFF_DIGEST_BYTES` | const | _local / re-exported_ |
| `HandoffSynthesisInput` | interface | _local / re-exported_ |
| `buildCrossHarnessHandoffDigest` | `(input: HandoffSynthesisInput) -> string` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/harness/harnessTypes.ts` — `HarnessId`
  - `src/stateStore/messageStore.ts` — `ChatMessage`, `PlanStepRecord`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Pure function; performs no I/O, VS Code calls, or store mutations.

## Security
- **Untrusted input:** All interpolated XML attributes (`from`, `to`, `status`, `role`) and XML element text (`step.title`, artifact descriptors, turn bodies) are escaped via `escapeXmlAttr` (`&`, `"`, `<`, `>`) so prior model output or filenames cannot break out of `<handoff_context>` markup.

## Design Decisions (Why)
- **Trim oldest turns first while keeping plan and references pinned:** When a long conversation is handed off across vendors, the active plan checklist, touched files, and most recent exchanges carry far higher signal than early turns.
- **Byte-based budget via `Buffer.byteLength(..., 'utf8')` with a 512-byte floor:** Ensures predictable wire/token overhead even for multi-byte Unicode text and guarantees the digest never drops all turns if the plan/references header is large.

## Invariants & Gotchas
- **At least one turn guaranteed when messages exist:** The budget check `usedBytes + blockBytes > remainingBudget && selectedTurnBlocks.length > 0` ensures the newest message is always included even if a single turn exceeds `remainingBudget`.
- **Artifact cap:** `<referenced_files>` is silently capped at the first `40` unique references in chronological message order.
- **Empty message guard:** Returns `''` when `input.messages` has no messages with non-whitespace `text`, which `HarnessSessionManager` checks before queuing a pending handoff.
- **Node `Buffer` dependency:** Uses global `Buffer.byteLength`, so this module targets the Node extension host runtime rather than the browser webview.

## Change Coupling
- **Code siblings:** Called by `src/harness/harnessSessionManager.ts` (`ensureSession`); reads `ChatMessage` and `PlanStepRecord` shapes from `src/stateStore/messageStore.ts` and `HarnessId` from `src/harness/harnessTypes.ts`.
