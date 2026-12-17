# `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts`

## Purpose
Pure text parsing and offset-tracking utilities for `@`, `@F:`, and `@@` mention triggers inside `<textarea>`.

## Exports
- `ActiveMentionMatch`: `{ trigger, query, start, end }`
- `detectMentionTrigger(text, caretIndex)` — scans backward to whitespace/start-of-input, checks longest prefix first (`@@` → `@F:`/`@f:` → `@`), and ignores mid-word `@` (e.g. emails).
- `reconcileTrackedMentions(previousText, nextText, mentions)` — shifts spans after edits and gracefully downgrades edited spans to plain text.
- `insertMentionToken(textarea, match, tokenLabel, contextId, pendingMentionId, mentions)` — replaces the trigger token with `${tokenLabel} `, updates caret position, and records the tracked span.
- `resolvePendingMentionId(mentions, pendingMentionId, finalContextId)` — replaces temporary IDs with the deduplicated `ContextReference.id` returned by the host.
