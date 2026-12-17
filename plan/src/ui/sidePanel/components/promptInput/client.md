# `src/ui/sidePanel/components/promptInput/client.ts`

## Purpose
Typed client-side webview script for the `promptInput` component (type-checked with DOM libs via `tsconfig.webview.json`, bundled by `esbuild` to `dist/webview/promptInput/client.js`, and loaded via `<script nonce="..." src="...">`).

## Behavior
1. **Initialization**: Reuses `window.__hkVsCodeApi` (calling `acquireVsCodeApi()` once if not yet initialized), reads `window.__hkPromptInputBootstrap` (`config` and `icons`, falling back to `UI_TEXT.DEFAULT_PLACEHOLDER` from `src/constants.ts`), seeds local option values from `config`, updates Send button state, and posts `{ type: 'ready' }`.
2. **Customizable Options**:
   - Delegates clicks on `button[data-option-id]` inside `#prompt-form`.
   - Cycles `choices` for `dropdown` options, toggles boolean `is-active` state for boolean options, and posts `{ type: 'optionAction', optionId, value }`.
   - Handles `{ type: 'updateConfig', config }` to dynamically re-render `#hint-bar`, `#top-options`, `#footer-left-options`, and `#footer-right-actions`.
3. **Message Submission**:
   - Submits on form submit (clicking `#send-button`) or pressing `Enter` without `Shift`; `Shift+Enter` inserts a newline and auto-resizes the textarea up to `160px`.
   - Ignores whitespace-only input; posts `{ type: 'sendMessage', text, selectedOptions }`, clears the input, and refocuses it.
4. **Message Printing**:
   - Handles `syncMessages` and `messageAdded` from the extension host, rendering message text strictly via `textContent` (never `innerHTML`), displaying clickable attached selection chips when `message.attachedSelections` is present, and scrolling `#message-list` to the bottom.
5. **Chat Selection Chips & Bookmarks View**:
   - Listens for the `hk-topbar-tab-change` window event from `topBar/client.ts` to toggle `#chat-view` and `#bookmarks-view` visibility when switching tabs (matching `TOP_BAR_ITEM_IDS.BOOKMARKS` from `src/constants.ts`).
   - Handles `syncChatSelections` to render removable file+line-range chips in `#chat-selection-chips` (click label to post `openSelection`, click `×` with `UI_TEXT.SELECTION_REMOVE_TOOLTIP` to post `removeChatSelection`).
   - Handles `syncBookmarks` to render bookmark cards in `#bookmarks-list` with code preview, click-to-open (`openSelection`), `UI_TEXT.BOOKMARK_ADD_TO_CHAT_LABEL` (`addBookmarkToChat`), remove (`removeBookmark` with `UI_TEXT.BOOKMARK_REMOVE_TOOLTIP`), count badge, and `Clear all` (`clearBookmarks`).
