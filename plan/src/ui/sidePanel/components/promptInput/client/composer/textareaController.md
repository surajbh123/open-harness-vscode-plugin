# `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts`

## Purpose
Manages prompt textarea auto-resizing (up to 160 px), Send (`↑`) vs. Stop (`■`) button toggling during active turns, `Enter`/`Shift+Enter` submission, `Escape` mid-turn cancellation, and inline mention span serialization.

## Exports
- `TextareaMentionHooks` — `{ handleInput, handleKeyDown, closePicker }`
- `TextareaDropdownHooks` — `{ handleKeyDown, closeDropdown }`
- `TextareaController` — `{ autoResize, updateSendButtonState, submitPrompt }`
- `createTextareaController(state, promptForm, promptInput, sendButton, vscode, mentionHooks, dropdownHooks?, slashHooks?): TextareaController`

## Behavior
- `updateSendButtonState()`:
  - When `state.harness.activeTurn` is set and the textarea is empty, switches `#send-button` into Stop (`■`) mode (`.is-stop`, enabled, `Stop generating (Esc)`).
  - Otherwise displays Send (`↑`) and disables the button when empty or while a turn is already streaming.
- Submitting with an active turn and empty textarea (or pressing `Escape` when neither dropdown nor mention picker is open) posts `{ type: 'cancelActiveTurn', turnId }`.
- Captures clipboard `paste` events containing image items (`image/png`, `image/jpeg`, `image/webp`, `image/gif`), reads them via `FileReader`, and posts `{ type: 'attachImageData', ... }`.
- Coordinates `keydown`/`input` events with option dropdown, slash picker, and mention picker hooks.
- Submitting when idle closes pickers, serializes tracked `inlineMentions` and `selectedOptions`, posts `{ type: 'sendMessage', ... }`, resets textarea height/state, and restores focus.
