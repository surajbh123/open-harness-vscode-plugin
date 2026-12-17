# `src/ui/sidePanel/components/promptInput/client.ts`

## Purpose
Typed client-side webview script for the `promptInput` component (type-checked with DOM libs via `tsconfig.webview.json`, bundled by `esbuild` to `dist/webview/promptInput/client.js`, and loaded via `<script nonce="..." src="...">`).

## Behavior
1. **Initialization**: Reuses `window.__hkVsCodeApi` (calling `acquireVsCodeApi()` once if not yet initialized), exits silently if `#message-list`, `#prompt-form`, `#prompt-input`, or `#send-button` is missing, reads `window.__hkPromptInputBootstrap` (`config` and `icons`, falling back to `UI_TEXT.DEFAULT_PLACEHOLDER` from `src/constants.ts` when `bootstrap.config` is omitted), seeds local option values from `config`, updates Send button state, and posts `{ type: 'ready' }`.
2. **Customizable Options**:
   - Delegates clicks on `button[data-option-id]` inside `#prompt-form` (ignoring unknown option IDs).
   - Cycles `choices` for `dropdown` options, toggles boolean `is-active` state for options whose configured `option.value` is a boolean, and posts `{ type: 'optionAction', optionId, value }` for every clicked option (passing the current stored value, or `undefined` for stateless action options like `add` and `settings`).
   - Handles `{ type: 'updateConfig', config }` to re-seed option values, update textarea `placeholder` (falling back to `UI_TEXT.DEFAULT_PLACEHOLDER`), toggle `.is-hidden` and update text/shortcut on `#hint-bar`, and re-render `#top-options`, `#footer-left-options`, and `#footer-right-actions`.
3. **Message Submission**:
   - On every `input` event, auto-resizes the textarea up to `160px` and updates `#send-button` disabled state (disabled when input is empty or whitespace-only).
   - Submits on form submit (clicking `#send-button`) or pressing `Enter` without `Shift`; `Shift+Enter` inserts a newline.
   - Ignores whitespace-only input; posts `{ type: 'sendMessage', text, selectedOptions }`, clears the input, resets textarea height and Send button state, and refocuses it.
4. **Message Printing**:
   - Handles `syncMessages` (clearing existing `.hk-message-item` elements and re-showing `#empty-state` when empty) and `messageAdded` from the extension host, rendering message text strictly via `textContent` (never `innerHTML`), displaying clickable attached selection chips (`basename:L{start}` or `basename:L{start}-{end}`) when `message.attachedSelections` is present, and scrolling `#message-list` to the bottom.
5. **Chat Selection Chips & Bookmarks View**:
   - Listens for the `hk-topbar-tab-change` window event from `topBar/client.ts` to toggle `#chat-view` and `#bookmarks-view` visibility when switching tabs (matching `TOP_BAR_ITEM_IDS.BOOKMARKS` from `src/constants.ts`).
   - Handles `syncChatSelections` to render removable file+line-range chips (`basename:L{start}` or `basename:L{start}-{end}`) in `#chat-selection-chips` (click label to post `openSelection`, click `×` with `UI_TEXT.SELECTION_REMOVE_TOOLTIP` to post `removeChatSelection`).
   - Handles `syncBookmarks` to render bookmark cards in `#bookmarks-list` with `<pre>` code preview (`lines.join('\n')` via `textContent`), click-to-open (`openSelection`), `+ Chat` action (`UI_TEXT.BOOKMARK_ADD_TO_CHAT_LABEL` with tooltip `UI_TEXT.BOOKMARK_ADD_TO_CHAT_TOOLTIP`, posting `addBookmarkToChat`), remove button (`removeBookmark` with `UI_TEXT.BOOKMARK_REMOVE_TOOLTIP`), `#bookmarks-count` badge, and visibility toggles for `#bookmarks-empty-state` and `#clear-bookmarks-btn` (`.is-hidden` when empty; clicking posts `clearBookmarks`).
