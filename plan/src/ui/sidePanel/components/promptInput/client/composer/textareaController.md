# `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts`

## Purpose
Controls `#prompt-input` auto-resizing (up to `160px`), `#send-button` disabled state, `Enter`/`Shift+Enter` submission, and `inlineMentions` payload serialization.

## Behavior
- Delegates `keydown` to `mentionHooks.handleKeyDown(event)` first so `Enter`, `Tab`, `ArrowUp`, `ArrowDown`, and `Escape` operate on the floating mention picker when open.
- On form submit or `Enter` without `Shift`, closes the picker, posts `{ type: 'sendMessage', text, inlineMentions, selectedOptions }`, clears the textarea and `state.trackedMentions`, resets height/send button, and refocuses the textarea.
