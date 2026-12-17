# `src/harness/crossHarnessHandoff.ts`

## Purpose
Synthesizes a deterministic, bounded (~16 KB) `<handoff_context>` XML digest when switching agent harnesses mid-conversation so the target harness seamlessly inherits prior context, active plan steps, and referenced files/bookmarks.

## Exports
- `MAX_HANDOFF_DIGEST_BYTES` (`16_384`)
- `HandoffSynthesisInput` — `{ fromHarnessId, toHarnessId, messages, maxBytes? }`
- `buildCrossHarnessHandoffDigest(input: HandoffSynthesisInput): string`

## Behavior
- Extracts the latest non-empty `planSteps` checklist and deduplicated workspace/bookmark references from `attachedContext` and `references`.
- Walks backward from the newest message to preserve the freshest user/assistant turns within the byte budget while trimming oldest turns first.
