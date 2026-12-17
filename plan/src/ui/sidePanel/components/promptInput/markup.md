# `src/ui/sidePanel/components/promptInput/markup.ts`

## Purpose
Builds the HTML shell for the Chat view (`#chat-view`), scrollable message list (`#message-list`), floating mention picker (`#mention-picker`), dedicated Attached Context tray (`#attached-context-tray`), drag-and-drop composer container (`#composer-drop-zone`), compact chip strip (`#chat-context-chips`), and bottom prompt form (`#prompt-form`).

## Exports
- `getPromptInputMarkup(config?: PromptInputConfig): string` — escapes dynamic strings, renders declarative option slots, sets ARIA autocomplete attributes (`aria-autocomplete="list"`, `aria-expanded="false"`, `aria-controls="mention-picker"`) on `#prompt-input`, and includes `#mention-picker` (`role="listbox"`) and `.hk-drop-overlay`.
