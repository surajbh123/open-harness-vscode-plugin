---
source: src/ui/sidePanel/components/promptInput/client.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: full
status: active
stability: internal
summary: Webview entry point that wires promptInput DOM elements to composer, context tray, picker, and message controllers and routes host IPC messages.
keywords: [prompt-input, webview-entry, ipc-router, message-dispatch, composer-orchestrator, topbar-visibility]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports: []
depends_on:
  - src/constants.ts
  - src/ui/sidePanel/components/promptInput/client/composer/index.ts
  - src/ui/sidePanel/components/promptInput/client/contextTray/index.ts
  - src/ui/sidePanel/components/promptInput/client/mentionPicker/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/index.ts
  - src/ui/sidePanel/components/promptInput/client/slashPicker/index.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
  - src/ui/sidePanel/components/shared/client/vscodeApi.ts
  - src/ui/sidePanel/components/shared/client/webviewState.ts
type_depends_on:
  - src/ui/sidePanel/components/bookmarks/config.ts
  - src/ui/sidePanel/components/promptInput/config.ts
  - src/ui/sidePanel/components/topBar/config.ts
used_by_count: 0
used_by: []
doc_hash: f0f2f8a8f34e
---

# `src/ui/sidePanel/components/promptInput/client.ts`

## Purpose
Webview browser entry point bundled by `esbuild` into `dist/webview/promptInput/client.js`. Acquires the shared VS Code webview API handle, initializes `ComposerState` from bootstrap data, wires all `promptInput` DOM elements to modular controllers, synchronizes Chat view visibility with the top bar, and dispatches inbound `ExtensionToWebviewMessage` events.
- **Out of scope:** Controller-specific UI logic (`client/composer/*`, `client/contextTray/*`, `client/mentionPicker/*`, `client/slashPicker/*`, `client/messages/*`), HTML skeleton generation (`src/ui/sidePanel/components/promptInput/markup.ts`), and extension-host IPC handlers (`src/ui/sidePanel/sidePanelProvider.ts`, `src/ui/sidePanel/context/*`, `src/ui/sidePanel/harnessMessageHandler.ts`).

## Data Flow
`Extension Host` --(`ExtensionToWebviewMessage` via `window` `message` event)--> `client.ts` router --> `optionsController` / `messageListController` / `mentionPickerController` / `textareaController` / `renderAttachedContext` --> `DOM`
`client.ts` startup --(`{ type: 'ready' }`)--> `Extension Host` (triggers initial hydration of messages, attached context, and harness state)

## Public Contract & References
### Behaviour & Side Effects
- **IIFE bootstrap (no named exports):** Executes immediately on script load inside an IIFE; reuses or initializes `window.__hkVsCodeApi = acquireVsCodeApi()` and reads `window.__hkPromptInputBootstrap` (`config`, `icons`), falling back to empty option slots and `UI_TEXT.DEFAULT_PLACEHOLDER`.
- **DOM guard:** Queries all expected `#chat-view`, `#message-list`, `#empty-state`, picker, dropdown, context chip, drop-zone, hint-bar, context-meter, option-slot, and form elements; exits early if required core nodes (`#message-list`, `#prompt-form`, `#prompt-input`, `#send-button`) are missing.
- **Controller wiring:** Instantiates `createComposerState`, `createOptionsController`, `createMessageListController`, `createMentionPickerController`, `createSlashPickerController`, `createTextareaController` (coordinating mention, dropdown, and slash keyboard hooks), and `attachContextDropZone(chatViewEl ?? dropZoneEl, ..., dropZoneEl)` (so dropping anywhere in `#chat-view` highlights `#composer-drop-zone` and attaches context).
- **Top-bar tab coordination:** Listens for `window` custom event `hk-topbar-tab-change` and toggles `#chat-view.is-hidden` only when `actionId === TOP_BAR_ITEM_IDS.BOOKMARKS && bookmarksMode === 'full'`, keeping Chat visible when Bookmarks is in split mode.
- **Turn lifecycle & priority banner:** Updates `state.harness.activeTurn` on `turnStarted` and clears it on `turnCompleted` (only when `turnId` matches), refreshes `#send-button` Send/Stop state, and renders the single priority-slotted 1-line `#composer-priority-banner` above `.hk-composer-outer` (`memory-only` > `restricted-mode` with `Trust Workspace` button > `queuedSwitch` with `Switch Now`/`×` > `quotaWarning` > dismissible `ephemeral-window`).
- **Turn & context window usage:** Forwards `turnUsageUpdated` messages carrying `messageId` to `messageListController.updateTurnUsage()` (so per-message response footers capture live or late token/cost updates) and translates `contextWindowUsed` / `contextWindowSize` into an `optionsController.applyHarnessState(...)` update so the context meter updates live mid-turn.

<!-- AUTO:REFS:START -->
_No TypeScript exports._
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `TOP_BAR_ITEM_IDS`, `UI_TEXT`
  - `src/ui/sidePanel/components/promptInput/client/composer/index.ts` — `createOptionsController`, `createTextareaController`
  - `src/ui/sidePanel/components/promptInput/client/contextTray/index.ts` — `attachContextDropZone`, `renderAttachedContext`
  - `src/ui/sidePanel/components/promptInput/client/mentionPicker/index.ts` — `createMentionPickerController`
  - `src/ui/sidePanel/components/promptInput/client/messages/index.ts` — `createMessageListController`
  - `src/ui/sidePanel/components/promptInput/client/slashPicker/index.ts` — `createSlashPickerController`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `createComposerState`
  - `src/ui/sidePanel/components/shared/client/vscodeApi.ts` — `getVsCodeApi`
  - `src/ui/sidePanel/components/shared/client/webviewState.ts` — `readWebviewState`, `saveConversationDraft`
- **Internal type-only dependencies:**
  - `src/ui/sidePanel/components/bookmarks/config.ts` — `BookmarksViewMode`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `ExtensionToWebviewMessage`, `PromptInputConfig`, `WebviewToExtensionMessage`
  - `src/ui/sidePanel/components/topBar/config.ts` — `TopBarConversationMeta`
<!-- AUTO:DEPS:END -->

- **Browser / Webview globals:** `acquireVsCodeApi()`, `window.__hkVsCodeApi`, `window.__hkPromptInputBootstrap`, DOM queries (`document.getElementById`), `window` `message` and `hk-topbar-tab-change` event listeners.
- **State & Storage:** Holds the in-memory `ComposerState` instance for the lifetime of the webview document; all durable state lives on the extension host.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `ready` | `{}` | Posted at end of IIFE startup to trigger host hydration |
| `host -> webview` | `syncMessages` | `{ messages }` | `messageListController.syncMessages()` |
| `host -> webview` | `messageAdded` | `{ message }` | `messageListController.appendMessage()` |
| `host -> webview` | `updateConfig` | `{ config }` | `optionsController.applyConfig()` |
| `host -> webview` | `syncAttachedContext` | `{ items }` | Sets `state.attachedContext`, calls `syncContextViews()`, and refreshes `#send-button` via `textareaControllerRef.updateSendButtonState()` |
| `host -> webview` | `contextSearchResults` | `{ requestId, trigger, folders, files, lines }` | `mentionPickerController.handleSearchResults()` |
| `host -> webview` | `contextItemAttached` | `{ item, pendingMentionId? }` | `mentionPickerController.handleContextItemAttached()` |
| `host -> webview` | `syncWorkspaceStorageState` | `{ storageMode, isTrusted, quotaWarning? }` | Updates `state.workspaceStorage` and re-renders `#composer-priority-banner` |
| `host -> webview` | `syncHarnessState` | `HarnessStateSnapshot` | `optionsController.applyHarnessState()`, `messageListController.syncAuthBanner()`, `renderPriorityBanner()`, `textareaControllerRef.updateSendButtonState()` |
| `host -> webview` | `turnStarted` | `{ messageId, turnId, harnessId, message? }` | Sets `state.harness.activeTurn`, calls `messageListController.handleTurnStarted()`, refreshes Send/Stop button |
| `host -> webview` | `assistantTextDelta` | `{ messageId, delta }` | `messageListController.appendAssistantTextDelta()` |
| `host -> webview` | `assistantThoughtDelta` | `{ messageId, delta }` | `messageListController.appendAssistantThoughtDelta()` |
| `host -> webview` | `turnUsageUpdated` | `{ messageId?, usage }` | Calls `messageListController.updateTurnUsage()` when `messageId` is present, and updates `contextWindow` via `optionsController.applyHarnessState()` when `contextWindowUsed` and `contextWindowSize` are defined |
| `host -> webview` | `turnPlanUpdated` | `{ messageId, steps }` | `messageListController.updateTurnPlan()` |
| `host -> webview` | `toolCallUpdated` | `{ messageId, toolCall }` | `messageListController.updateToolCall()` |
| `host -> webview` | `toolApprovalRequested` | `{ messageId, request }` | `messageListController.showToolApproval()` |
| `host -> webview` | `agentQuestionRequested` | `{ messageId, request }` | `messageListController.showAgentQuestion()` |
| `host -> webview` | `turnCompleted` | `{ messageId, turnId, status, finalMessage?, errorMessage? }` | Clears matching `state.harness.activeTurn`, calls `messageListController.completeAssistantTurn()`, refreshes Send/Stop button |

*Note: Outbound user-action messages (`sendMessage`, `cancelActiveTurn`, `selectHarness`, `setHarnessOption`, `refreshHarnesses`, `testHarnessConnection`, `openAddContextPicker`, `attachDroppedUris`, `attachImageData`, `openContextItem`, `removeContextItem`, `clearContextItems`, `searchContext`, `attachContextItem`, `triggerHarnessLogin`, `resolveToolApproval`, `resolveAgentQuestion`, `openDiffPreview`, `optionAction`) are emitted directly by the child controllers using the shared `vscode` API handle.*

## Design Decisions (Why)
- **Shared `window.__hkVsCodeApi` singleton:** VS Code throws if `acquireVsCodeApi()` is called more than once in the same webview document; caching the instance on `window.__hkVsCodeApi` lets `promptInput`, `topBar`, and `bookmarks` webview bundles share one messaging bridge safely.
- **Deferred `textareaControllerRef` closure:** Breaks the cyclic dependency where `mentionPickerController` and `slashPickerController` need to trigger `autoResize()` and `updateSendButtonState()` after token insertion while `textareaController` delegates `input` and `keydown` events to both pickers.

## Invariants & Gotchas
- **Runtime boundary:** Compiled for the browser webview bundle; never import `vscode` or Node.js modules.
- **Handshake ordering:** The `window` `message` listener MUST be registered before posting `{ type: 'ready' }` so synchronous or immediate host responses are never dropped.
- **Stale `turnCompleted` guard:** `turnCompleted` only clears `state.harness.activeTurn` when `state.harness.activeTurn?.turnId === data.turnId`, preventing a late completion event from clearing a subsequent turn's active state.
- **Defensive message check:** Ignores `message` events whose payload is nullish or lacks a string `type` field, and silently ignores unknown message types (including legacy `syncChatSelections`).

## Change Coupling
- **Code siblings:** Adding or altering message types requires matching updates in `src/ui/sidePanel/components/promptInput/config.ts` (`ExtensionToWebviewMessage`, `WebviewToExtensionMessage`) and extension-host emitters in `src/ui/sidePanel/sidePanelProvider.ts` / `src/ui/sidePanel/harnessMessageHandler.ts`.
- **Companion assets:** DOM IDs must stay in sync with `src/ui/sidePanel/components/promptInput/markup.ts`, bootstrap shape with `script.ts`, and `hk-topbar-tab-change` event details with `src/ui/sidePanel/components/topBar/client.ts`.
- **Build config:** `esbuild.js` bundles this entry point into `dist/webview/promptInput/client.js`.
