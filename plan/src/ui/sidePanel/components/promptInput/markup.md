# `src/ui/sidePanel/components/promptInput/markup.ts`

## Purpose
Generates the initial HTML markup for the Chat view (`#chat-view`), scrollable message list (`#message-list`), floating mention picker (`#mention-picker`), floating slash picker (`#slash-picker`), floating option dropdown (`#option-dropdown`), telemetry hint bar (`#hint-bar` with `#hint-status-dot`, `#context-meter`, and `#compact-trigger-btn`), and bottom-pinned prompt composer card (`#prompt-form` with compact `#chat-context-chips`).

## Exports
- `getPromptInputMarkup(config?: PromptInputConfig): string`
