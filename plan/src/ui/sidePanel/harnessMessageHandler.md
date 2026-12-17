# `src/ui/sidePanel/harnessMessageHandler.ts`

## Purpose
Bridges the Zolari side-panel webview with `HarnessSessionManager`, `HarnessRegistry`, and `ConversationStore`, enabling dynamic harness/mode/model/effort selection, live streaming assistant turns, mid-turn cancellation, 1-click CLI login, and full state re-hydration when the side panel re-opens.

## Exports
- `HarnessMessageHandlerDeps` — dependency bag (`conversationStore`, `messageStore`, `harnessRegistry`, `harnessSessionManager`, `postToWebview`).
- `HarnessMessageHandler` (implements `vscode.Disposable`).

## Key Methods & Behavior
- `constructor(deps)` — subscribes to `harnessSessionManager.onEvent(...)` to forward coalesced streaming events and session state changes to the webview.
- `dispose()` — disposes the session manager event subscription.
- `notifyDiscoveryReady()` — hydrates persisted conversation messages (if not yet loaded) and posts `syncHarnessState` once startup CLI discovery completes.
- `syncToWebview()` — called on webview `ready`; loads persisted messages into `MessageStore` (preserving any in-flight streaming message), posts `syncMessages`, and posts `syncHarnessState` (including `activeTurn`, `connectionState`, `authMethods`, `models`, `modes`, `effortLevels`, and `availableHarnesses`).
- `handleWebviewMessage(message)` — routes:
  - `selectHarness`: connects/switches the active conversation to the chosen harness via `harnessSessionManager.ensureSession(...)` and updates `connectionState` (`connecting` → `ready`, `auth_required`, or `error`).
  - `setHarnessOption`: ensures a session is active, updates `model`, `mode`, or `effort` via `harnessSessionManager.setSessionOption(...)`, and refreshes `syncHarnessState`.
  - `cancelActiveTurn`: calls `harnessSessionManager.cancelActiveTurn(conversationId)`.
  - `triggerHarnessLogin`: opens an integrated VS Code terminal via `harnessRegistry.openLoginTerminal(harnessId)`.
- `handlePromptSubmission(storedMessage)` — persists the user prompt in `ConversationStore`, connects/reuses the target harness, invokes `harnessSessionManager.sendPrompt(...)` (which creates the streaming assistant placeholder in `MessageStore`), posts `turnStarted`, and handles auth/connection errors gracefully by recording an error assistant bubble and pushing `syncHarnessState`.
- Event forwarding (`handleHarnessEvent`):
  - `session.ready` → `syncHarnessState` (`ready`)
  - `assistant.text.delta` → `assistantTextDelta`
  - `assistant.thought.delta` → `assistantThoughtDelta`
  - `usage.updated` → `turnUsageUpdated` (updates cached `contextWindow`)
  - `turn.completed` → `turnCompleted` + `syncHarnessState` (clears `activeTurn`)
  - `harness.auth_required` → `syncHarnessState` (`auth_required` + `authMethods`)
  - `harness.error` → `syncHarnessState` (`error` or `auth_required` on fatal errors)
