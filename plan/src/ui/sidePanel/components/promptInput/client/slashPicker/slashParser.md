---
source: src/ui/sidePanel/components/promptInput/client/slashPicker/slashParser.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Detects an active leading /command trigger at the start of the prompt textarea before any whitespace.
keywords: [slash-parser, slash-commands, trigger-detection, regex, textarea]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ActiveSlashTrigger
  - detectSlashTrigger
depends_on: []
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client/slashPicker/index.ts
  - src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts
doc_hash: 2780891b94f9
---

# `src/ui/sidePanel/components/promptInput/client/slashPicker/slashParser.ts`

## Purpose
Purely parses the prompt textarea prefix to detect an active leading `/` slash-command trigger when the caret sits within the initial command token before any whitespace.
- **Out of scope:** Command filtering, keyboard navigation, and command insertion (`src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts`) and popover rendering (`src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerView.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `detectSlashTrigger(text, caretPosition)`: Pure parser returning `{ query, start: 0, end: caretPosition }` when `caretPosition > 0`, `text` starts with `'/'`, the prefix `text.slice(0, caretPosition)` contains no whitespace, and matches `/^\/([a-zA-Z0-9:_-]*)$/`. Returns `null` otherwise (including once whitespace is typed after the command or if disallowed characters appear).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ActiveSlashTrigger` | interface | `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts` |
| `detectSlashTrigger` | `(text: string, caretPosition: number) -> ActiveSlashTrigger \| null` | `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts` (`handleInput()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- **Runtime boundary:** Zero imports; pure webview utility that must never import `vscode` or Node APIs.
- **Anchored at index `0`:** Slash commands only trigger at the very start of the prompt (`start` is always `0`); mid-prompt `/` characters (such as file paths) are intentionally ignored.
- **Allowed token characters:** Only ASCII letters, digits, `:`, `_`, and `-` (`[a-zA-Z0-9:_-]*`) are accepted so namespaced commands (e.g., `/plugin:cmd`) work while paths containing a second `/` close the picker immediately.
- **Caret-bounded slice:** Evaluates `text.slice(0, caretPosition)` rather than the entire first token, so moving the caret before whitespace re-activates detection for the prefix up to the caret.

## Change Coupling
- **Code siblings:** Consumed by `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts` and re-exported by `src/ui/sidePanel/components/promptInput/client/slashPicker/index.ts`.
