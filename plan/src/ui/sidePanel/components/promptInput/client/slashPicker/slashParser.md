# `src/ui/sidePanel/components/promptInput/client/slashPicker/slashParser.ts`

## Purpose
Detects an active `/command` trigger when the prompt textarea begins with `/` and the caret sits inside the command token before any whitespace.

## Exports
- `ActiveSlashTrigger` — `{ query: string; start: number; end: number }`
- `detectSlashTrigger(text: string, caretPosition: number): ActiveSlashTrigger | null`
