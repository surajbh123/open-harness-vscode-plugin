---
source: src/ui/sidePanel/components/promptInput/client/mentionPicker/index.ts
runtime: webview
layer: webview-ui
domain: context
tier: minimal
status: active
stability: public-api
summary: Barrel re-exports for the floating @, @F:, and @@ mention picker parser, view, and controller.
keywords: [mention-picker, barrel, context, autocomplete, webview]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ActiveMentionMatch
  - detectMentionTrigger
  - insertMentionToken
  - reconcileTrackedMentions
  - resolvePendingMentionId
  - MentionPickerController
  - createMentionPickerController
  - getFlattenedCandidates
  - renderMentionPickerView
depends_on:
  - src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts
  - src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts
  - src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/components/promptInput/client.ts
doc_hash: f80a016a67a6
---

# `src/ui/sidePanel/components/promptInput/client/mentionPicker/index.ts`

## Purpose
Re-exports the public symbols of the floating `@` / `@F:` / `@@` context mention picker module (`mentionParser`, `mentionPickerController`, and `mentionPickerView`) for the prompt composer client.
- **Out of scope:** Trigger parsing (`src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts`), DOM rendering (`src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts`), and search/keyboard orchestration (`src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts`: `ActiveMentionMatch`, `detectMentionTrigger`, `insertMentionToken`, `reconcileTrackedMentions`, `resolvePendingMentionId`
- From `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts`: `MentionPickerController`, `createMentionPickerController`
- From `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts`: `getFlattenedCandidates`, `renderMentionPickerView`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts` — `ActiveMentionMatch`, `detectMentionTrigger`, `insertMentionToken`, `reconcileTrackedMentions`, `resolvePendingMentionId`
  - `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts` — `createMentionPickerController`, `MentionPickerController`
  - `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts` — `getFlattenedCandidates`, `renderMentionPickerView`
<!-- AUTO:DEPS:END -->
