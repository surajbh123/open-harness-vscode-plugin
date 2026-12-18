# `src/ui/sidePanel/harnessMessageHandler.ts`

## Purpose
Bridges the Zolari side-panel webview with `HarnessSessionManager`, `HarnessRegistry`, and `ConversationStore`, enabling dynamic harness/mode/model/effort selection, live streaming assistant turns, plan checklists, tool/diff cards with native `vscode.diff` preview, inline cooperative approvals & `ask_user` questions, mid-turn cancellation, 1-click CLI login, and full state re-hydration when the side panel re-opens.

## Exports
- `HarnessMessageHandlerDeps` — dependency bag (`conversationStore`, `messageStore`, `harnessRegistry`, `harnessSessionManager`, `postToWebview`).
- `HarnessMessageHandler` (implements `vscode.Disposable`).

## Key Methods & Behavior
- `constructor(deps)` — subscribes to `harnessSessionManager.onEvent(...)` and registers a virtual read-only `vscode.TextDocumentContentProvider` under scheme `zolari-diff` for native side-by-side diffs.
- `dispose()` — disposes event subscriptions, virtual diff provider, and cached diff/approval/question maps.
- `notifyDiscoveryReady()` — hydrates persisted conversation messages and posts `syncHarnessState` once startup CLI discovery completes.
- `syncToWebview()` — called on webview `ready`; re-hydrates persisted messages (including in-flight streaming turns), `syncHarnessState`, and any unresolved `toolApprovalRequested` / `agentQuestionRequested` cards.
- `handleWebviewMessage(message)` — routes `selectHarness`, `testHarnessConnection` (verifies connectivity for a harness—connecting the live session when testing the active harness without an in-flight turn or probing with a temporary adapter otherwise—and updates its per-harness `connectionStatus` to `ready`, `auth_required`, or `error`), `refreshHarnesses` (re-runs `harnessRegistry.discoverAll()` with `isRefreshingHarnesses` progress state and pushes updated discovery results), `setHarnessOption`, `cancelActiveTurn`, `triggerHarnessLogin`, `resolveToolApproval`, `resolveAgentQuestion`, `openDiffPreview` (opening `vscode.diff` with `zolari-diff:` virtual before/after documents or a `diff` document for unified patches), and `runArenaCompare` (executing `harnessSessionManager.runArenaCompare(...)` and posting both side-by-side Arena results).
- `handlePromptSubmission(storedMessage)` — persists the user prompt, ensures a connected harness session, dispatches `harnessSessionManager.sendPrompt(...)`, posts `turnStarted`, and records error assistant bubbles on connection/auth failure.
- Event forwarding (`handleHarnessEvent`):
  - `session.ready` → `syncHarnessState`
  - `assistant.text.delta` → `assistantTextDelta`
  - `assistant.thought.delta` → `assistantThoughtDelta`
  - `plan.updated` → `turnPlanUpdated`
  - `tool.started` / `tool.updated` / `tool.completed` / `diff.proposed` / `diff.applied` → caches diff + emits `toolCallUpdated`
  - `interaction.approval_requested` → caches pending approval + emits `toolApprovalRequested`
  - `interaction.question_requested` → caches pending question + emits `agentQuestionRequested`
  - `usage.updated` → `turnUsageUpdated`
  - `turn.completed` → `turnCompleted` + `syncHarnessState`
  - `harness.auth_required` / `harness.error` → `syncHarnessState`
