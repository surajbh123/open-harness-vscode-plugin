# `src/ui/sidePanel/components/promptInput/client.ts`

## Purpose
Webview browser entry point bundled by `esbuild` into `dist/webview/promptInput/client.js`. Wires DOM references (`#chat-view`, `#message-list`, `#mention-picker`, `#option-dropdown`, `#attached-context-tray`, `#chat-context-chips`, `#composer-drop-zone`, `#hint-bar`, `#hint-status-dot`, `#prompt-form`, `#prompt-input`, `#send-button`) to modular controllers and routes inbound `ExtensionToWebviewMessage` events.

## Behavior
- Initializes `ComposerState` from `window.__hkPromptInputBootstrap` (`config`, `icons`).
- Instantiates `createOptionsController`, `createMessageListController`, `createMentionPickerController`, `createTextareaController` (coordinating both mention picker and option dropdown keyboard hooks), and `attachContextDropZone`.
- Listens for `hk-topbar-tab-change` to hide `#chat-view` only when Bookmarks is in `full` mode.
- Routes host messages:
  - `syncMessages`, `messageAdded`, `updateConfig`, `syncAttachedContext`, `contextSearchResults`, `contextItemAttached`
  - `syncHarnessState`: updates dropdowns/telemetry via `optionsController.applyHarnessState`, updates login banner via `messageListController.syncAuthBanner`, and refreshes Send/Stop button state.
  - `turnStarted`, `assistantTextDelta`, `assistantThoughtDelta`, `turnUsageUpdated`, `turnCompleted`: drives live streaming assistant bubbles, context window telemetry, and Send/Stop button toggling.
- Posts `{ type: 'ready' }` on startup so the host re-hydrates messages, context, and harness state.
