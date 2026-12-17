# `src/ui/sidePanel/components/promptInput/client.ts`

## Purpose
Slim webview entry point for the `promptInput` component (bundled by `esbuild` to `dist/webview/promptInput/client.js`). Initializes shared `ComposerState` and orchestrates the feature-segregated client modules under `client/`.

## Behavior
1. Acquires/reuses `window.__hkVsCodeApi` and reads `window.__hkPromptInputBootstrap` (`config`, `icons`), exiting silently if core DOM elements (`#message-list`, `#prompt-form`, `#prompt-input`, `#send-button`) are missing.
2. Instantiates and wires:
   - `createComposerState` (`client/state/composerState.ts`)
   - `createOptionsController` (`client/composer/optionsController.ts`)
   - `createMessageListController` (`client/messages/messageListController.ts`)
   - `createMentionPickerController` (`client/mentionPicker/mentionPickerController.ts`)
   - `createTextareaController` (`client/composer/textareaController.ts`)
   - `attachContextDropZone` & `renderAttachedContext` (`client/contextTray/`)
3. Listens for `hk-topbar-tab-change` to hide `#chat-view` only when Bookmarks is in `'full'` mode.
4. Handles incoming extension messages (`syncMessages`, `messageAdded`, `updateConfig`, `syncAttachedContext`, `contextSearchResults`, `contextItemAttached`) and posts `{ type: 'ready' }` on startup.
