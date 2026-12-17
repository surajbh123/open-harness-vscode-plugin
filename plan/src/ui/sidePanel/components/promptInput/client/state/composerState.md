# `src/ui/sidePanel/components/promptInput/client/state/composerState.ts`

## Purpose
Central mutable client-side state container shared across the composer toolbar, context tray, mention picker, and message list modules.

## Exports
- `VsCodeWebviewApi<TMessage>`
- `TrackedMention`: `{ contextId, pendingMentionId?, start, end, rawText }`
- `MentionPickerState`: tracks open flag, active `trigger` (`@`, `@F:`, `@@`), `query`, `triggerStart`, `triggerEnd`, incrementing `requestId`, `activeIndex`, and grouped candidate lists (`folders`, `files`, `lines`).
- `ComposerState`: holds active `config`, `icons`, `optionValues`, `attachedContext`, `contextDisplayMode`, `trackedMentions`, `lastTextareaValue`, and `picker`.
- `createComposerState(config, icons): ComposerState`
