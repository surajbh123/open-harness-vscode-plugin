---
source: src/ui/sidePanel/components/promptInput/localSlashCommands.ts
runtime: shared
layer: util
domain: side-panel
tier: standard
status: active
stability: public-api
summary: Browser-safe built-in Zolari local slash command registry (`/rename`, alias `/title`) and parser with `//rename` harness-forwarding escape hatch.
keywords: [slash-commands, rename, local-commands, escape-hatch, composer]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - LocalSlashCommandId
  - LocalSlashCommandDefinition
  - ParsedLocalSlashCommand
  - LOCAL_SLASH_COMMANDS
  - isLocalSlashCommandName
  - parseLocalSlashCommand
  - stripEscapedDoubleSlash
depends_on: []
used_by_count: 3
used_by:
  - src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts
  - src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: afdc9c306629
---

# `src/ui/sidePanel/components/promptInput/localSlashCommands.ts`

## Purpose
Defines Zolari's extensible built-in local slash command registry (`LOCAL_SLASH_COMMANDS`), collision lookup (`isLocalSlashCommandName`), invocation parser (`parseLocalSlashCommand`), and double-slash escape unwrapper (`stripEscapedDoubleSlash`) shared across `#slash-picker`, `textareaController.ts`, and `ZolariSidePanelProvider`.
- **Out of scope:** Host execution of `/rename` (`src/ui/sidePanel/conversationMessageHandler.ts`) and picker UI rendering (`src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerView.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `LOCAL_SLASH_COMMANDS`: Registers `/rename` (alias `/title`, `argsHint: '[new title]'`, `acceptsArgs: true`, `allowDuringActiveTurn: true`).
- `parseLocalSlashCommand(rawText)`: Matches a single leading `/` + registered command/alias + optional whitespace-separated args; explicitly ignores `//...` escapes so shadowed harness commands can be forwarded.
- `stripEscapedDoubleSlash(rawText)`: Converts `//rename ...` (or `//title ...`) into `/rename ...` before forwarding to the active harness, leaving non-local double-slash strings untouched.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `LocalSlashCommandId` | type | _local / re-exported_ |
| `LocalSlashCommandDefinition` | interface | _local / re-exported_ |
| `ParsedLocalSlashCommand` | interface | _local / re-exported_ |
| `LOCAL_SLASH_COMMANDS` | const | `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts` |
| `isLocalSlashCommandName` | `(commandName: string) -> boolean` | `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts` (`handleInput()`) |
| `parseLocalSlashCommand` | `(rawText: string) -> ParsedLocalSlashCommand \| null` | `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts` (`submitPrompt()`, `updateSendButtonState()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleSendMessage()`) |
| `stripEscapedDoubleSlash` | `(rawText: string) -> string` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleSendMessage()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

## Invariants & Gotchas
- Must stay free of `vscode` and Node-only imports so both extension host and webview bundles can share exact parsing semantics.
