# `src/ui/sidePanel/components/promptInput/client/slashPicker/slashPickerController.ts`

## Purpose
Coordinates `#prompt-input` input and keyboard events (`ArrowDown`, `ArrowUp`, `Enter`, `Tab`, `Escape`) with `detectSlashTrigger` and `renderSlashPickerView` to surface and insert harness-advertised slash commands.

## Exports
- `SlashPickerController` — `{ handleInput(): void; handleKeyDown(event: KeyboardEvent): boolean; closePicker(): void }`
- `createSlashPickerController(state, pickerEl, promptInput, onInsert): SlashPickerController`
