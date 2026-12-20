---
source: src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Manages the floating / slash-command picker lifecycle, filtering harness-advertised commands and handling keyboard navigation and insertion.
keywords: [slash-picker, slash-commands, controller, keyboard-navigation, autocomplete]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - SlashPickerController
  - createSlashPickerController
depends_on:
  - src/ui/sidePanel/components/promptInput/client/slashPicker/slashParser.ts
  - src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerView.ts
  - src/ui/sidePanel/components/promptInput/localSlashCommands.ts
type_depends_on:
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/promptInput/client.ts
  - src/ui/sidePanel/components/promptInput/client/slashPicker/index.ts
doc_hash: a29385c12b82
---

# `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts`

## Purpose
Coordinates `#prompt-input` input and keyboard events with `detectSlashTrigger` and `renderSlashPickerView` to filter harness-advertised `state.harness.slashCommands` in memory and insert the selected `/command ` prefix at the start of the prompt.
- **Out of scope:** Trigger regex parsing (`src/ui/sidePanel/components/promptInput/client/slashPicker/slashParser.ts`), DOM row rendering (`src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerView.ts`), and fetching/syncing `slashCommands` from the active harness (`src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts` and extension-host harness manager).

## Data Flow
`syncHarnessState -> state.harness.slashCommands` + `#prompt-input (input)` --> `handleInput()` --> `detectSlashTrigger()` --> `in-memory filter` --> `renderSlashPickerView()`

`Command Select (Enter/Tab/Mouse)` --> `selectCommand()` --> `promptInput.value = "/cmd " + after` + `closePicker()` + `onInsert()` + `promptInput.focus()`

## State Machine & Lifecycle
- **States:** `closed` -> `open` -> `closed`
- **Transitions & Guards:**
  - `closed` -> `open`: `handleInput()` detects a leading `/` trigger **and** `state.harness.slashCommands.length > 0`; filters commands case-insensitively by name or description, resets `activeIndex = 0`, and renders.
  - `open` -> `closed`: triggered when the trigger disappears or `slashCommands` is empty on `handleInput()`, on `Escape`, on command selection, or via explicit `closePicker()` (e.g., on form submit).

## Public Contract & References
### Behaviour & Side Effects
- `createSlashPickerController(state, pickerEl, promptInput, onInsert)`: Allocates private closure state (`isOpen`, `activeTrigger`, `filteredCommands`, `activeIndex`) and returns a `SlashPickerController`.
- `SlashPickerController.handleInput()`: Reads `promptInput.selectionStart ?? 0`, checks `detectSlashTrigger`, closes if no trigger or no advertised commands exist, otherwise filters `state.harness.slashCommands` by case-insensitive substring match against stripped `cmd.name` or `cmd.description` and renders `#slash-picker`.
- `SlashPickerController.handleKeyDown(event)`: Returns `false` when closed. Handles `Escape` (closes and returns `true`). When `filteredCommands` is empty, returns `false` so other keys fall through to the textarea. Otherwise consumes `ArrowDown`/`ArrowUp` (wrapping `activeIndex`) and `Enter`/`Tab` (inserting the active command).
- `SlashPickerController.closePicker()`: Resets closure state, adds `is-hidden`, and clears `pickerEl` via `replaceChildren()`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `SlashPickerController` | interface | _local / re-exported_ |
| `createSlashPickerController` | `(state, pickerEl, promptInput, onInsert) -> SlashPickerController` | `src/ui/sidePanel/components/promptInput/client.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/slashPicker/slashParser.ts` — `ActiveSlashTrigger`, `detectSlashTrigger`
  - `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerView.ts` — `renderSlashPickerView`, `SlashCommandEntry`
  - `src/ui/sidePanel/components/promptInput/localSlashCommands.ts` — `isLocalSlashCommandName`, `LOCAL_SLASH_COMMANDS`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `ComposerState`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Reads `state.harness.slashCommands` and `state.icons` from `ComposerState`; keeps picker open/filter/index state in local closure variables rather than `ComposerState`.
- **DOM side effects:** Directly mutates `promptInput.value`, caret selection (`setSelectionRange`), focus, and `pickerEl` visibility/children on command selection or close.

## Performance & Async Behaviour
- **Synchronous local filtering:** Unlike `mentionPickerController`, slash-command filtering runs synchronously in memory against `state.harness.slashCommands` with zero debounce and no webview-to-host IPC round-trip.

## Invariants & Gotchas
- **Runtime boundary:** Never import `vscode` or Node APIs here; runs in the webview bundle only.
- **Keyboard precedence:** `textareaController.ts` invokes `optionsController.handleKeyDown` first, then `slashPickerController.handleKeyDown`, then `mentionPickerController.handleKeyDown`.
- **No Shift+Enter guard:** `handleKeyDown` handles `Enter` and `Tab` whenever `isOpen && filteredCommands.length > 0` without checking `!event.shiftKey`; pressing `Shift+Enter` while a slash suggestion is highlighted selects the command rather than inserting a newline.
- **No outside-click listener:** Unlike `mentionPickerController`, this controller does not register a `document` click listener; it closes on `Escape`, prompt submission, or edits that break the leading `/command` token.
- **Does not show when harness advertises zero commands:** `handleInput()` short-circuits and closes if `state.harness.slashCommands.length === 0`, so the empty-harness message in `slashPickerView.ts` is only unreachable through this guard unless called directly.

## Change Coupling
- **Code siblings:** Wired in `src/ui/sidePanel/components/promptInput/client.ts` and `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts`; depends on `state.harness.slashCommands` populated via `syncHarnessState` in `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`.
