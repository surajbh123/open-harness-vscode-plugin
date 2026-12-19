---
source: src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts
runtime: webview
layer: webview-ui
domain: context
tier: standard
status: active
stability: internal
summary: Parses @, @F:, and @@ mention triggers before the caret, reconciles tracked mention spans across edits, and inserts formatted mention tokens.
keywords: [mention-parser, trigger-detection, offset-reconciliation, tracked-mentions, textarea]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ActiveMentionMatch
  - detectMentionTrigger
  - reconcileTrackedMentions
  - insertMentionToken
  - resolvePendingMentionId
depends_on: []
type_depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client/mentionPicker/index.ts
  - src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts
doc_hash: d68a70a906e6
---

# `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts`

## Purpose
Provides text parsing, edit-offset reconciliation, token insertion, and pending-ID resolution utilities for inline `@`, `@F:`, and `@@` context mentions inside the prompt `<textarea>`.
- **Out of scope:** Debounced search IPC and keyboard orchestration (`src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts`), popover DOM rendering (`src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts`), and submitted message pill rendering (`src/ui/sidePanel/components/promptInput/client/messages/inlineRefsRenderer.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `detectMentionTrigger(text, caretIndex)`: Scans backward from `caretIndex` to the nearest whitespace or start of input and inspects the token using longest-prefix priority (`@@` -> case-insensitive `@F:`/`@f:` -> `@`). Returns `null` when `caretIndex` is out of bounds or the token does not begin with `@` (preventing mid-word triggers such as email addresses).
- `reconcileTrackedMentions(previousText, nextText, mentions)`: Computes a single common-prefix/common-suffix edit window between `previousText` and `nextText`. Keeps spans strictly before the edit if `rawText` still matches, shifts spans strictly after the edit by `nextText.length - previousText.length` if bounds and `rawText` match, and drops any span overlapping the edit so edited mentions downgrade cleanly to plain text.
- `insertMentionToken(textarea, match, tokenLabel, contextId, pendingMentionId, mentions)`: Mutates `textarea.value` and caret selection (`textarea.setSelectionRange`) by replacing `[match.start, match.end)` with `tokenLabel` plus a trailing space unless the following character is already whitespace, reconciles existing mentions against the edit, and returns the updated spans sorted ascending by `start`.
- `resolvePendingMentionId(mentions, pendingMentionId, finalContextId)`: Purely maps matching pending spans to the deduplicated `ContextReference.id` returned by the extension host and clears `pendingMentionId`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ActiveMentionMatch` | interface | _local / re-exported_ |
| `detectMentionTrigger` | `(text: string, caretIndex: number) -> ActiveMentionMatch \| null` | `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts` (`handleInput()`) |
| `reconcileTrackedMentions` | `(previousText: string, nextText: string, mentions: readonly TrackedMention[]) -> TrackedMention[]` | `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts` (`handleInput()`) |
| `insertMentionToken` | `(textarea, match, tokenLabel, contextId, pendingMentionId, mentions) -> TrackedMention[]` | `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts` (`selectCandidate()`) |
| `resolvePendingMentionId` | `(mentions: readonly TrackedMention[], pendingMentionId: string, finalContextId: string) -> TrackedMention[]` | `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts` (`handleContextItemAttached()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ContextTrigger`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `TrackedMention`
<!-- AUTO:DEPS:END -->

- **DOM side effects:** Only `insertMentionToken` mutates `HTMLTextAreaElement.value` and selection range; `detectMentionTrigger`, `reconcileTrackedMentions`, and `resolvePendingMentionId` are pure functions.

## Design Decisions (Why)
- **Single-edit diff with `rawText` verification:** Using a common-prefix/common-suffix window avoids heavyweight diffing on every keystroke while still verifying `nextText.slice(start, end) === mention.rawText` so paste/replace operations never leave stale offsets pointing at unrelated characters.
- **Graceful downgrade on edit:** Overlapping edits drop the tracked mention rather than blocking typing or maintaining complex contenteditable nodes, keeping `#prompt-input` a plain accessible `<textarea>`.
- **Case-insensitive `@F:` normalization:** Matching `/^@[fF]:/` and normalizing `trigger` to `'@F:'` lets users type `@f:` without holding Shift while keeping the extension host contract strictly typed to `ContextTrigger`.

## Invariants & Gotchas
- **Runtime boundary:** Never import `vscode` or Node APIs here; runs exclusively in the webview browser bundle.
- **Span excludes trailing space:** `insertMentionToken` records `end: match.start + tokenLabel.length` (excluding any appended trailing space), while placing the caret after the space (`match.start + insertedText.length`).
- **Sorted non-overlapping output:** `insertMentionToken` returns spans sorted by `start`; downstream serialization (`textareaController.ts`) and rendering (`inlineRefsRenderer.ts`) rely on valid `[start, end)` bounds within `textarea.value`.
- **Caret bounds:** `detectMentionTrigger` returns `null` for `caretIndex <= 0` or `caretIndex > text.length`; callers must pass `textarea.selectionStart`.

## Change Coupling
- **Code siblings:** `ContextTrigger` in `src/stateStore/context/contextTypes.ts`, `TrackedMention` in `src/ui/sidePanel/components/promptInput/client/state/composerState.ts`, and callers in `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts`.
