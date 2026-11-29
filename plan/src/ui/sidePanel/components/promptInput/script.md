# `src/ui/sidePanel/components/promptInput/script.ts`

## Purpose
Generates the client-side inline webview script for the `promptInput` component (executed inside the provider's nonce-protected `<script>` tag).

## Exports
- `getPromptInputScript(initialConfig?: PromptInputConfig): string` — serializes `initialConfig` (defaulting to `DEFAULT_PROMPT_INPUT_CONFIG`) and `PROMPT_INPUT_ICONS` into an IIFE that handles webview interactions and extension messaging.

## Behavior
1. **Initialization**: Reuses `window.__hkVsCodeApi` (calling `acquireVsCodeApi()` once if not yet initialized), seeds local option values from `initialConfig`, updates Send button state, and posts `{ type: 'ready' }`.
2. **Customizable Options**:
   - Delegates clicks on `button[data-option-id]` inside `#prompt-form`.
   - Cycles `choices` for `dropdown` options, toggles boolean `is-active` state for boolean options, and posts `{ type: 'optionAction', optionId, value }`.
   - Handles `{ type: 'updateConfig', config }` to dynamically re-render `#hint-bar`, `#top-options`, `#footer-left-options`, and `#footer-right-actions`.
3. **Message Submission**:
   - Submits on form submit (clicking `#send-button`) or pressing `Enter` without `Shift`; `Shift+Enter` inserts a newline and auto-resizes the textarea up to `160px`.
   - Ignores whitespace-only input; posts `{ type: 'sendMessage', text, selectedOptions }`, clears the input, and refocuses it.
4. **Message Printing**:
   - Handles `syncMessages` and `messageAdded` from the extension host, rendering message text strictly via `textContent` (never `innerHTML`) and scrolling `#message-list` to the bottom.
