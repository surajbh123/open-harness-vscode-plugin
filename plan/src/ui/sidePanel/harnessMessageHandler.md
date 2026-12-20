---
source: src/ui/sidePanel/harnessMessageHandler.ts
runtime: extension-host
layer: messaging
domain: side-panel
tier: full
status: active
stability: internal
summary: Bridges side-panel webview messages with `HarnessSessionManager`, `HarnessRegistry`, and `ConversationStore`, streaming turns, diffs, approvals, questions, Arena comparisons, and re-hydration.
keywords: [harness-bridge, webview-messaging, streaming, zolari-diff, approvals, arena-mode, rehydration]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - HarnessMessageHandlerDeps
  - HarnessMessageHandler
depends_on:
  - src/constants.ts
  - src/harness/index.ts
  - src/stateStore/conversationRuntimeRegistry.ts
  - src/stateStore/conversationSerializer.ts
  - src/stateStore/messageStore.ts
  - src/ui/sidePanel/toolLocations/index.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/stateStore/context/index.ts
  - src/stateStore/conversationStore.ts
  - src/stateStore/storage/index.ts
  - src/ui/sidePanel/components/promptInput/config.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 0b03a071834c
---

# `src/ui/sidePanel/harnessMessageHandler.ts`

## Purpose
Bridges the Zolari side-panel webview with `HarnessSessionManager`, `HarnessRegistry`, and `ConversationStore`. Owns harness selection, connectivity testing, discovery refresh, dynamic model/mode/effort updates, live streaming turns, plan checklists, tool/diff tracking with native `vscode.diff` previews (`zolari-diff:` virtual scheme), inline tool approvals & structured agent questions, parallel 2-harness Arena Mode comparisons, 1-click CLI login, and full webview re-hydration on `ready`.
- **Out of scope:** Webview HTML shell and core prompt/bookmark/context routing (`src/ui/sidePanel/sidePanelProvider.ts`), subprocess lifecycle & multi-conversation session ownership (`src/harness/harnessSessionManager.ts`), CLI binary discovery (`src/harness/harnessRegistry.ts`), and webview DOM rendering (`src/ui/sidePanel/components/promptInput/*`).

## Data Flow
- **Prompt & control path:** `Webview` --(`sendMessage` / `selectHarness` / `setHarnessOption` / `resolveToolApproval` / ...)--> `HarnessMessageHandler` --> `ConversationStore` + `HarnessSessionManager` / `HarnessRegistry`
- **Streaming event path:** `IHarnessAdapter` --> `HarnessSessionManager.onEvent` --> `HarnessMessageHandler.handleHarnessEvent()` --> `deps.postToWebview(...)` --> `Webview`
- **Diff preview path:** `diff.proposed` / `diff.applied` -> cached in `diffsByToolCallId` -> webview `openDiffPreview` -> `zolari-diff:` `TextDocumentContentProvider` -> `vscode.diff` editor.

## State Machine & Lifecycle
- **Connection states (`connectionState`):** `'disconnected'` -> `'connecting'` -> `'ready'` | `'auth_required'` | `'error'`.
- **Per-harness status (`harnessConnectionStatuses`):** `'untested'` -> `'testing'` -> `'ready'` | `'auth_required'` | `'error'`.
- **Hydration & Turn Guards:**
  - `hydrateConversationIfNeeded()` runs at most once (`messagesHydrated` flag), initializing `ConversationStore`, loading or creating the active thread, restoring `thread.harnessId`, and populating `MessageStore` only if empty.
  - `handleTestHarnessConnection()` ignores duplicate calls while a harness is already `'testing'`; when testing the active harness with no in-flight turn, establishes and keeps the live session via `ensureSession()`, otherwise probes using a temporary adapter disposed in `finally`.
  - `handleRefreshHarnesses()` guards against concurrent runs via `isRefreshingHarnesses` and evicts stale `harnessConnectionStatuses` entries for harnesses no longer available.
  - `dispose()` disposes `eventSubscription` and `diffProviderDisposable`, and clears all in-memory diff/tool/approval/question maps.

## Public Contract & References
### Behaviour & Side Effects
- `HarnessMessageHandler.constructor(deps)`: Accepts or creates a `ConversationRuntimeRegistry`, attaches per-conversation `MessageStore` persistence hooks (`onMessageAdded`, `onDeltaDirty` 2 s `checkpointMessage`, `onMessageMutated` 500 ms checkpoint / 250 ms enrichment, `onMessageFinalized`), wires `hasPendingInteraction` onto `HarnessSessionManager`, subscribes to `conversationId`-tagged `harnessSessionManager.onEvent()`, and registers the `zolari-diff` `TextDocumentContentProvider`.
- `HarnessMessageHandler.activateConversation(conversationId, switchGeneration)`: Atomically switches and hydrates a conversation in canonical order: flushes active delta buffer synchronously, emits `activeConversationChanged`, emits **`syncHarnessState` first**, prepares attachment webview URIs and emits `syncMessages` (with `syncedDeltaSeqByMessageId`), invokes `onActiveConversationContextSync`, and replays only this thread's unresolved approvals and questions.
- `HarnessMessageHandler.handleHarnessEvent({ conversationId, event })`: Updates the owning `ConversationRuntime` unconditionally, suppresses DOM-mutating streaming IPC when `conversationId !== activeConversationId` (stamping `conversationId`, `switchGeneration`, and monotonic `deltaSeq` when active), updates trailing switch dividers on `history.transferred`, emits `messageUpdated` on `session.ready` model alias refinement, drains `runtime.queuedSwitch` on `turn.completed`, marks `unreadCompletion` on background `turn.completed`, and notifies `onConversationStatusChanged`.
- Mid-conversation switching (`selectHarness`, `setHarnessOption`, `cancelQueuedSwitch`, `revertFailedHarnessSwitch`): Serialized per conversation via `runtimeRegistry.enqueueLifecycle()`; queues switches cleanly during active streaming turns (or cancels pending approvals/questions and active turns when `forceCancelActiveTurn` is set), resets stale `lastContextWindow`, preserves `previousHarnessId` on auth/connect errors for 1-click revert, and emits/collapses/removes `role: 'system'` switch dividers (`messageAdded`/`messageUpdated`/`messageRemoved`).
- `HarnessMessageHandler.cancelPersistenceTimers(conversationId)` / `flushPendingCheckpointsSync()`: Cancels per-conversation checkpoint/enrichment timers on thread deletion, or flushes all timers across runtimes on shutdown.
- **Diff cache hydration & post-turn persistence:** `performHydration()` restores `lastContextWindow` and rehydrates `diffsByToolCallId` from persisted `toolCalls[]` (with `handleOpenDiffPreview()` also falling back to scanning `MessageStore`). Late `usage.updated` events resolve recent turns via a bounded 20-entry `turnToMessageId` map and persist via `messageStore.mergeMessageUsage()`; `verifyAndPatchToolLocations()` persists verified locations via `messageStore.patchToolCallLocations()`; `handleRunArenaCompare()` persists both the user prompt and `arenaMeta`-tagged side responses.
- `HarnessMessageHandler.handleWebviewMessage(message)`: Dispatches 12 harness-specific message types (see Webview Messaging table, including `downloadHarnessResponse` and `openHarnessResponseInEditor`), returning `true` when handled and `false` otherwise.
- `HarnessMessageHandler.handlePromptSubmission(storedMessage)`: Promotes any staged `image` or pasted `file` attachments (`attachmentRelPath` starting with `_staging/`) into `attachments/<conversationId>/` via `workspaceStorageService.promoteStagedAttachments()`, persists the updated user message (emitting `messageUpdated` with hydrated `webviewUri` when active), resolves target harness (explicit selection -> active session -> first available probe -> first enabled config), calls `harnessSessionManager.sendPrompt(...)`, posts `messageUpdated` for the user message when `sentPrompt` was recorded, tracks `turnToMessageId` and `activeTurn`, posts `turnStarted`, and on failure records an error assistant bubble in-thread while classifying auth errors via `isAuthErrorMessage()`.
- **Tool call preview & location verification:** `tool.started`, `tool.updated`, and `tool.completed` synchronously extract candidate file locations via `extractRawToolLocationsSync()` (so filenames render immediately with 0 ms latency), forward bounded (`<= 4000` chars), ANSI-stripped `inputPreview` and `outputPreview` strings onto `ToolCallViewModel` (preserved across `diff.proposed` / `diff.applied` updates), and fire-and-forget `verifyAndPatchToolLocations()` via `ToolLocationVerifier` to resolve canonical paths, workspace-relative `displayPath`, and disk `verified` status in the background and push a `toolCallUpdated` patch only when metadata changes.
- **Raw prompt & response export / editor inspection:** `handleDownloadHarnessResponse()` reads the authoritative `ChatMessage` from `MessageStore` (for user prompts, preferring stored `sentPrompt` or reconstructing the `<attached_context>` XML envelope via `translateToXmlEnvelope()`; for assistant responses, falling back to `fallbackText`, thoughts, or error text), opens `vscode.window.showSaveDialog` pre-filled with `zolari-<harness>-prompt-<YYYYMMDD-HHMMSS>.txt` or `zolari-<harness>-response-<YYYYMMDD-HHMMSS>.txt`, writes UTF-8 via `vscode.workspace.fs.writeFile`, and displays an information toast with an `Open File` action. `handleOpenHarnessResponseInEditor()` opens the raw prompt or response in an untitled `plaintext` VS Code editor tab.
- `HarnessMessageHandler.dispose()`: Disposes event subscription, virtual diff provider, cached maps, and `locationVerifier.clear()`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `HarnessMessageHandlerDeps` | interface | _local / re-exported_ |
| `HarnessMessageHandler` | class (implements `vscode.Disposable`) | `src/ui/sidePanel/conversationMessageHandler.ts`; `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider`, `ZolariSidePanelProvider.constructor()`) |
| `.constructor` | `(deps: HarnessMessageHandlerDeps)` | *constructed via `HarnessMessageHandler`* |
| `.getActiveConversationId` | `() -> string \| undefined` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.handleCreateConversation()`, `ConversationMessageHandler.handleDeleteConversation()`, `ConversationMessageHandler.handleExecuteLocalSlashCommand()`, `ConversationMessageHandler.handleRenameConversation()`, `ConversationMessageHandler.handleRequestRenameConversation()`, `ConversationMessageHandler.handleSearchConversations()`, +3); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.addDroppedFileBytesToContext()`, `ZolariSidePanelProvider.addResourceUrisToContext()`, `ZolariSidePanelProvider.getActiveConversationId()`, `ZolariSidePanelProvider.getChatSelectionStore()`, `ZolariSidePanelProvider.getContextStore()`, `ZolariSidePanelProvider.getMessageStore()`, +4) |
| `.getSwitchGeneration` | `() -> number` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.nextSwitchGeneration()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleSendMessage()`) |
| `.getLastSelectedHarnessId` | `() -> HarnessId \| undefined` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.activateFallbackConversation()`, `ConversationMessageHandler.handleCreateConversation()`, `ConversationMessageHandler.handleExecuteLocalSlashCommand()`, `ConversationMessageHandler.handleSearchConversations()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.getLastSelectedHarnessId()`) |
| `.getRuntimeRegistry` | `() -> ConversationRuntimeRegistry` | _internal / unused_ |
| `.cancelPersistenceTimers` | `(conversationId: string) -> void` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.commitPermanentDelete()`, `ConversationMessageHandler.handleDeleteConversation()`) |
| `.flushPendingCheckpointsSync` | `() -> void` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.flushPersistenceSync()`) |
| `.dispose` | `() -> void` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.dispose()`) |
| `.notifyDiscoveryReady` | `() -> void` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.notifyHarnessDiscoveryReady()`) |
| `.syncToWebview` | `() -> Promise<void>` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleWebviewMessage()`) |
| `.activateConversation` | `(conversationId: string, switchGeneration: number) -> Promise<void>` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.activateFallbackConversation()`, `ConversationMessageHandler.handleCreateConversation()`, `ConversationMessageHandler.handleSwitchConversation()`) |
| `.handleWebviewMessage` | `(message: WebviewToExtensionMessage) -> boolean` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleWebviewMessage()`) |
| `.ensureConversationHydrated` | `(requestedConversationId?: string) -> Promise<string>` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleSendMessage()`) |
| `.handlePromptSubmission` | `(storedMessage: ChatMessage, requestedConversationId?: string) -> Promise<void>` | `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.handleSendMessage()`) |
| `.ensureActiveConversationId` | `() -> Promise<string>` | _internal / unused_ |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`, `WORKSPACE_STORAGE`
  - `src/harness/index.ts` — `ActiveSessionSnapshot`, `ApprovalResolution`, `ConversationHarnessEvent`, `createDefaultHarnessCapabilities`, `HarnessCapabilities`, `HarnessId`, `HarnessRegistry`, `HarnessSessionManager` *(+3 more)*
  - `src/stateStore/conversationRuntimeRegistry.ts` — `ConversationRuntime`, `ConversationRuntimeRegistry`
  - `src/stateStore/conversationSerializer.ts` — `isSubstantiveMessage`
  - `src/stateStore/messageStore.ts` — `ChatMessage`, `cloneChatMessage`, `MessageStore`, `ToolCallDiff`
  - `src/ui/sidePanel/toolLocations/index.ts` — `extractRawToolLocationsSync`, `ToolLocationVerifier`, `VerifiedToolLocation`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/stateStore/context/index.ts` — `ContextReference`
  - `src/stateStore/conversationStore.ts` — `ConversationStore`
  - `src/stateStore/storage/index.ts` — `WorkspaceStorageService`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `AgentQuestionViewModel`, `ExtensionToWebviewMessage`, `HarnessAuthMethodView`, `HarnessCapabilitiesView`, `HarnessItemConnectionStatus`, `HarnessStateSnapshot`, `HarnessSummaryView`, `ToolApprovalViewModel` *(+2 more)*
- **External packages:** `fs/promises`, `path`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.Disposable`, `vscode.workspace.registerTextDocumentContentProvider('zolari-diff', ...)`, `vscode.workspace.openTextDocument`, `vscode.workspace.fs.writeFile`, `vscode.window.showSaveDialog`, `vscode.window.showTextDocument`, `vscode.window.showInformationMessage`, `vscode.window.showErrorMessage`, `vscode.commands.executeCommand('vscode.diff', ...)`, `vscode.workspace.workspaceFolders`.
- **State & Storage:** Mutates injected `MessageStore` and `ConversationStore`; keeps transient maps in memory (`diffVirtualContents`, `diffsByToolCallId`, `toolCallsById`, `pendingApprovals`, `pendingQuestions`, `turnToMessageId`, `harnessConnectionStatuses`).
- **Workspace Trust & Approvals:** Bridges interactive `toolApprovalRequested` / `resolveToolApproval` (supporting `updatedInput` and `feedback`) and `agentQuestionRequested` / `resolveAgentQuestion` between adapters and inline chat cards.
- **Lifecycle & Disposables:** Implements `vscode.Disposable`; owned and disposed by `ZolariSidePanelProvider.dispose()`.

### Webview Messaging
| Direction | Message Type | Payload | Handler / Emitter |
|---|---|---|---|
| `webview -> host` | `selectHarness` | `{ harnessId }` | `handleSelectHarness()` |
| `webview -> host` | `testHarnessConnection` | `{ harnessId }` | `handleTestHarnessConnection()` |
| `webview -> host` | `refreshHarnesses` | `{}` | `handleRefreshHarnesses()` |
| `webview -> host` | `setHarnessOption` | `{ key, value }` | `handleSetHarnessOption()` |
| `webview -> host` | `cancelActiveTurn` | `{}` | `handleCancelActiveTurn()` |
| `webview -> host` | `triggerHarnessLogin` | `{ harnessId, authMethodId? }` | `handleTriggerHarnessLogin()` |
| `webview -> host` | `resolveToolApproval` | `{ requestId, decision, feedback?, updatedInput? }` | `handleResolveToolApproval()` |
| `webview -> host` | `resolveAgentQuestion` | `{ requestId, answers }` | `handleResolveAgentQuestion()` |
| `webview -> host` | `openDiffPreview` | `{ toolCallId }` | `handleOpenDiffPreview()` |
| `webview -> host` | `runArenaCompare` | `{ leftHarnessId, rightHarnessId, text }` | `handleRunArenaCompare()` |
| `webview -> host` | `downloadHarnessResponse` | `{ messageId, fallbackText?, harnessId? }` | `handleDownloadHarnessResponse()` |
| `webview -> host` | `openHarnessResponseInEditor` | `{ messageId, fallbackText?, harnessId? }` | `handleOpenHarnessResponseInEditor()` |
| `host -> webview` | `syncMessages` | `{ messages }` | `syncToWebview()` |
| `host -> webview` | `syncHarnessState` | `HarnessStateSnapshot` (active harness, summaries, capabilities, models/modes/efforts/slashCommands, connection/auth/error/turn/usage state) | `postHarnessStateSync()` |
| `host -> webview` | `turnStarted` | `{ messageId, turnId, harnessId, message }` | `handlePromptSubmission()` |
| `host -> webview` | `assistantTextDelta` | `{ messageId, delta }` | `handleHarnessEvent('assistant.text.delta')` |
| `host -> webview` | `assistantThoughtDelta` | `{ messageId, delta }` | `handleHarnessEvent('assistant.thought.delta')` |
| `host -> webview` | `turnPlanUpdated` | `{ messageId, steps }` | `handleHarnessEvent('plan.updated')` |
| `host -> webview` | `toolCallUpdated` | `{ messageId, toolCall }` | `handleHarnessEvent('tool.started' \| 'tool.updated' \| 'tool.completed' \| 'diff.proposed' \| 'diff.applied')` |
| `host -> webview` | `toolApprovalRequested` | `{ messageId, request }` | `handleHarnessEvent('interaction.approval_requested')`, `syncToWebview()` |
| `host -> webview` | `agentQuestionRequested` | `{ messageId, request }` | `handleHarnessEvent('interaction.question_requested')`, `syncToWebview()` |
| `host -> webview` | `turnUsageUpdated` | `{ messageId, usage }` | `handleHarnessEvent('usage.updated')` |
| `host -> webview` | `turnCompleted` | `{ messageId, turnId, status, finalMessage, errorMessage? }` | `handleHarnessEvent('turn.completed')` |
| `host -> webview` | `messageAdded` | `{ message }` | `recordErrorAssistantMessage()`, `handleRunArenaCompare()` |

## Error Handling
- **Throws:** Public async handlers catch connection, option-update, cancel, and discovery errors internally rather than leaving unhandled rejections from fire-and-forget webview message routing.
- **Surfaces to user:**
  - Connection/prompt failures record a finalized error assistant bubble in-thread (`recordErrorAssistantMessage`) and update `connectionState` (`'auth_required'` vs `'error'`) + `lastErrorMessage` in `syncHarnessState`.
  - Missing diff previews display `vscode.window.showInformationMessage(...)`.
- **Logging:** Logs failures via dev `logger` under `LOG_SCOPES.SIDE_PANEL` (`error` on prompt dispatch failure, `warn` on connect/test/refresh/option/cancel failures).

## Security
- **Untrusted input:** Validates non-empty IDs/text (`harnessId`, `trimmed` Arena prompt) before dispatching; projects `HarnessCapabilities` and `HarnessAuthMethod` through allow-listed view mappers (`toWebviewCapabilities`, `authMethodsView`) so internal adapter fields (such as raw terminal args) are not leaked to the webview.
- **Virtual diff URI encoding:** Uses `path.basename(diff.filePath)` and `encodeURIComponent(toolCallId)` when constructing `zolari-diff:/before/...` and `zolari-diff:/after/...` URIs, keeping virtual diff reads strictly scoped to the in-memory `diffVirtualContents` map.
- **Login delegation:** `triggerHarnessLogin` delegates to `harnessRegistry.openLoginTerminal(harnessId)` rather than accepting arbitrary shell commands from webview messages.

## Performance & Async Behaviour
- Streams deltas directly (`assistantTextDelta`, `assistantThoughtDelta`, `toolCallUpdated`) without resending the full message array on every chunk.
- `handleTestHarnessConnection()` avoids disrupting an active turn by instantiating and disposing an isolated temporary adapter when testing a non-active harness or while a turn is running.
- `handleRunArenaCompare()` awaits `harnessSessionManager.runArenaCompare()` (which executes both harnesses in parallel) and then stores and posts both finalized side bubbles with timing headers.

## Design Decisions (Why)
- **Read-only `zolari-diff:` `TextDocumentContentProvider`:** Lets users inspect proposed or applied file diffs inside VS Code's native side-by-side diff editor without creating temp files on disk (falling back to an untitled `diff`-language document when only a unified `patch` string is provided).
- **Pending approval/question replay on `syncToWebview()`:** Because webviews can be disposed and recreated while an agent turn is blocked waiting for user approval, replaying `pendingApprovals` and `pendingQuestions` on `ready` prevents deadlocked turns.
- **Auth-error heuristic (`isAuthErrorMessage`):** Automatically synthesizes a fallback `terminal-login` auth method when CLI adapters fail with auth/401 errors outside ACP's structured `authMethods` flow.

## Invariants & Gotchas
- **Single `zolari-diff` provider registration:** Registering `vscode.workspace.registerTextDocumentContentProvider('zolari-diff', ...)` assumes at most one live `HarnessMessageHandler` instance per extension host; secondary or isolated instances must pass `registerDiffProvider: false` in `HarnessMessageHandlerDeps` (defaults to `true`) to avoid a duplicate-scheme registration error.
- **Turn-to-message resolution:** `resolveMessageIdForTurn(turnId)` checks `turnToMessageId` first and falls back to `activeTurn.messageId`; `turn.completed` deletes the `turnToMessageId` entry and clears `activeTurn`.
- **Active session overrides `connectionState`:** In `postHarnessStateSync()`, whenever `harnessSessionManager.getActiveSession(activeConversationId)` exists, `connectionState` is reported as `'ready'` regardless of transient local errors, and the active harness's per-item `connectionStatus` is forced to `'ready'` unless `'testing'`.
- **Status mapping on completion:** Adapter `NormalizedHarnessEvent` `turn.completed` statuses (`'success' | 'cancelled' | 'error'`) are mapped to webview statuses (`'completed' | 'cancelled' | 'error'`).

## Change Coupling
- **Code siblings:** Tightly coupled to `WebviewToExtensionMessage`, `ExtensionToWebviewMessage`, `HarnessStateSnapshot`, and view models in `src/ui/sidePanel/components/promptInput/config.ts`, webview client handlers in `src/ui/sidePanel/components/promptInput/client/*`, `NormalizedHarnessEvent` in `src/harness/harnessTypes.ts`, and `HarnessSessionManager` in `src/harness/harnessSessionManager.ts`.
