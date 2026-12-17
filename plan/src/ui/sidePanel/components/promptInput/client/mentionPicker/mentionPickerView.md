# `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts`

## Purpose
Renders the floating `#mention-picker` popover above the composer with categorised sections (`FOLDERS`, `FILES`, `LINES`), type badges, empty states, keyboard footer hints, and ARIA listbox semantics.

## Exports
- `getFlattenedCandidates(state)` — flattens `[...folders, ...files, ...lines]` in display order.
- `renderMentionPickerView(pickerEl, textarea, state, onHoverIndex, onSelectCandidate)` — updates DOM rows (`role="option"`, `aria-selected`), syncs `aria-expanded` and `aria-activedescendant` on `#prompt-input`, scrolls active option into view, and binds mouse hover/selection handlers.
