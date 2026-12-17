# `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts`

## Purpose
Orchestrates trigger detection, debounced `searchContext` requests (`60ms`), stale-response filtering by `requestId`, keyboard navigation (`ArrowUp`, `ArrowDown`, `Enter`, `Tab`, `Escape`), outside-click dismissal, and inline mention insertion.

## Exports
- `MentionPickerController`: `{ handleInput, handleKeyDown, handleSearchResults, handleContextItemAttached, closePicker }`
- `createMentionPickerController(state, pickerEl, textarea, vscode, onTextareaMutated)` — connects textarea input/keydown events to `mentionParser` and `mentionPickerView`, and posts `attachContextItem` with `pendingMentionId` on selection.
