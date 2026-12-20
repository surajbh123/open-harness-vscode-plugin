---
source: src/harness/harnessSessionManager.ts
runtime: extension-host
layer: service
domain: harness
tier: full
status: active
stability: public-api
summary: Orchestrates pooled persistent harness sessions per conversation with idle eviction, 40 ms delta coalescing, session resume/respawn, MCP injection, and cross-harness handoffs.
keywords: [session-manager, process-pool, delta-coalescing, idle-eviction, session-resume, cross-harness-handoff, mcp-injection]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - EnsureSessionOptions
  - ActiveSessionSnapshot
  - HarnessSessionManager
depends_on:
  - src/constants.ts
  - src/harness/arenaRunner.ts
  - src/harness/conversationHistoryTransfer.ts
  - src/harness/harnessDiagnosticsChannel.ts
  - src/harness/promptContextTranslator.ts
  - src/stateStore/conversationSerializer.ts
  - src/stateStore/storage/pathSecurity.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/harness/harnessRegistry.ts
  - src/harness/harnessTypes.ts
  - src/stateStore/conversationStore.ts
  - src/stateStore/messageStore.ts
  - src/stateStore/storage/storageTypes.ts
used_by_count: 6
used_by:
  - src/extension.ts
  - src/harness/index.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
  - src/ui/sidePanel/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 505c2de167cc
---

# `src/harness/harnessSessionManager.ts`

## Purpose
Orchestrates persistent agent harness sessions across conversation threads, enforcing at most one live child process per conversation with idle eviction, ~40 ms streaming delta coalescing, watermark-verified `resumeSession` recovery, model-switch respawn fallback, automatic IDE MCP server injection, declarative complete-history transfer (`conversationHistoryTransfer.ts`), and Arena Mode delegation.
- **Out of scope:** Harness configuration, Workspace Trust gating, and adapter instantiation (`src/harness/harnessRegistry.ts`), complete-history XML serialization and compaction (`src/harness/conversationHistoryTransfer.ts`), parallel Arena execution (`src/harness/arenaRunner.ts`), and webview UI dispatch (`src/ui/sidePanel/harnessMessageHandler.ts`).

## Data Flow
```text
SidePanel / HarnessController
  --(ensureSession / sendPrompt / setSessionOption)--> HarnessSessionManager
    ├── pool.get(conversationId) | registry.createAdapter() --> adapter.connect() --> verified resumeSession() | startSession(mcpServers)
    ├── (on sendPrompt) computeHistorySyncPlan() --> buildConversationHistoryPayload() --> wireInput.historyTransfer
    ├── adapter.sendTurn() --> creates MessageStore placeholder (with harnessDisplayName/modelLabel) + activeTurn + emits history.transferred
    └── adapter.onEvent() --> bufferDelta (40 ms) / flushDeltaBuffer()
          ├── MessageStore (appendMessageDelta, updateMessageTurnState, finalizeMessage)
          ├── ConversationStore (updateThreadMetadata, updateHarnessSessionWatermark on session.ready & turn.completed)
          └── eventEmitter.fire(ConversationHarnessEvent { conversationId, event }) --> UI subscribers
```

## State Machine & Lifecycle
- **States (per `conversationId` in `pool`):** `disconnected` -> `connecting` -> `idle` (pooled, `activeTurn === undefined`, `idleTimer` armed) -> `streaming` (`activeTurn` set, deltas coalesced every `40 ms`) -> `idle` (on `turn.completed`) -> `disposed` (on idle eviction, harness switch, respawn, or shutdown).
- **Transitions & Guards:**
  - **Same-harness reuse:** `ensureSession` returns the existing pooled session and resets `idleTimer` when `existing.harnessId === targetHarnessId`.
  - **Mid-turn switch guard:** Throws if `ensureSession` requests a different harness while `existing.activeTurn` is defined (`"Cannot switch agent harness while a turn is in progress. Cancel the active turn first."`).
  - **Concurrent turn guard:** `sendPrompt` throws if `pooled.activeTurn` is already set for that conversation.
  - **Mid-thread handoff:** Switching from `previousHarnessId` to a different `targetHarnessId` on a thread with existing messages stores a bounded (~16 KB) digest in `pendingHandoffs`, consumed and prepended once on the next `sendPrompt` wire call.
  - **Session resume fallback:** When `thread.externalSessionId` exists on the same harness and `capabilities.sessionResume` + `adapter.resumeSession` are available, tries `resumeSession`; if that fails, logs a warning and transparently starts a fresh `startSession`.
  - **Active-turn idle deferral:** When `idleTimer` fires during an active turn (`pooled.activeTurn` is truthy), it re-arms the timer instead of evicting the process.
  - **Fatal error eviction:** When an adapter emits `harness.error` with `fatal: true`, `handleAdapterEvent` finalizes any remaining `activeTurn` as `'error'`, clears `activeTurn`, and evicts the dead session from `pool` (`disposeConversationSession`) before firing the event to listeners so the next selection or prompt cleanly reconnects and resumes.

## Public Contract & References
### Behaviour & Side Effects
- `setMcpServerProvider(provider?)`: Registers a callback queried during `ensureSession` whenever `capabilities.mcpServerInjection === true` so Zolari's local HTTP MCP server is injected into `startSession` / `resumeSession`.
- `setHasPendingInteractionPredicate(predicate?)`: Registers a predicate identifying conversations with pending approvals/questions so neither the 30-minute idle timer nor the LRU pool cap evicts blocked sessions.
- `ensureSession(conversationId, requestedHarnessId?)`: Deduplicates concurrent connections per `conversationId` via `connectingPromises`, enforces the `HARNESS_CONFIG.MAX_POOLED_SESSIONS` (4) LRU idle eviction cap before spawning new processes, connects/resumes/starts the session, persists `{ harnessId, externalSessionId }` to `ConversationStore`, and applies configured `defaults` (`model`, `mode`, `effort`) via `setSessionOption`. Disposes subscription and adapter if setup fails partway.
- `sendPrompt(conversationId, input, options?)`: Ensures a session, logs external attached folders via `extractAdditionalDirectories`, computes watermark-driven history transfer on `wireInput`, formats the exact dispatched `sentPrompt` via `formatPromptSentToHarness()` and records it onto `options.userMessageId` in `options.messageStore` via `setMessageSentPrompt()`, records `startedAt` and calls `adapter.sendTurn`, optionally creates a streaming assistant placeholder in `options.messageStore`, and tracks `activeTurn` (recording `firstTokenAt` on the first non-empty text or thought delta, merging `usage.updated` snapshots including `turnUsage`/`cumulativeUsage`/`costUsd`, backfilling `event.finalText` if streamed text was empty, and passing `{ completedAt, durationMs, firstTokenMs }` into `finalizeMessage` on `turn.completed`).
- `respawnConversationSession(conversationId)`: Disposes the conversation's pooled process, calls `registry.reloadConfigs()`, and calls `ensureSession(conversationId, previousHarnessId)` so updated startup flags take effect and `resumeSession` reloads prior history when supported.
- `restartAllSessions()`: Sequentially disposes every pooled session and re-runs `registry.discoverAll()`.
- `runArenaCompare(options)` / `onArenaEvent(listener)`: Delegates parallel read-only 2-harness comparison runs and progress events to its owned `ArenaRunner`.
- `flushActiveDeltaBuffer(conversationId)`: Synchronously flushes any coalesced text/thought deltas for a conversation to `MessageStore` before snapshotting for webview hydration.
- `prepareShutdownSync()` / `awaitProcessExit(timeoutMs?)`: Strict 3-phase shutdown helpers — `prepareShutdownSync()` synchronously flushes active delta buffers, marks every in-flight streaming turn `'interrupted'` (`interruptedReason: 'extension_host_restarted'`) with pending/running tool calls marked `'failed'`, clears timers, and initiates non-blocking adapter disposal; `awaitProcessExit(500)` caps process-exit wait time.
- `disposeConversationSession(conversationId, reason?, options?)`: Clears `pendingHandoffs`, best-effort cancels active turns (500 ms cap) on `'delete'`, optionally suppresses delta/interruption events (`suppressEvents: true`), clears timers, and disposes the pooled adapter.
- `dispose()`: Single-flight disposal delegating to `prepareShutdownSync()` + `awaitProcessExit(500)` and disposing `eventEmitter`.
- **Orphan diff synthesis & thinking duration:** `handleAdapterEvent()` populates bounded `inputPreview`/`outputPreview` on tool calls, synthesizes an `'edit'` `ToolCallRecord` when `diff.proposed`/`diff.applied` arrives without a prior `tool.started`, and tracks `thinkingStartedAt`/`thinkingDurationMs` for `"Thought for Ns"` hydration.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `EnsureSessionOptions` | interface | _local / re-exported_ |
| `ActiveSessionSnapshot` | interface | `src/ui/sidePanel/harnessMessageHandler.ts` |
| `HarnessSessionManager` | class | `src/extension.ts` (`activate()`, `module`); `src/ui/sidePanel/conversationMessageHandler.ts`; `src/ui/sidePanel/harnessMessageHandler.ts`; `src/ui/sidePanel/index.ts`; `src/ui/sidePanel/sidePanelProvider.ts` |
| `.constructor` | `(registry, conversationStore, diagnostics)` | *constructed via `HarnessSessionManager`* |
| `.setMcpServerProvider` | `(provider?: () => HarnessMcpServerConfig \| undefined) -> void` | `src/extension.ts` (`activate()`) |
| `.setHasPendingInteractionPredicate` | `(predicate?: (conversationId: string) => boolean) -> void` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.constructor()`, `HarnessMessageHandler.dispose()`) |
| `.onEvent` | `(listener: (event: ConversationHarnessEvent) => void) -> vscode.Disposable` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.constructor()`) |
| `.onArenaEvent` | `(listener: (event: ArenaProgressEvent) => void) -> vscode.Disposable` | _internal / unused_ |
| `.runArenaCompare` | `(options: ArenaRunOptions) -> Promise<ArenaRunResult>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleRunArenaCompare()`) |
| `.getActiveSession` | `(conversationId: string) -> ActiveSessionSnapshot \| undefined` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.buildHarnessSummaryList()`, `HarnessMessageHandler.handlePromptSubmission()`, `HarnessMessageHandler.handleSelectHarness()`, `HarnessMessageHandler.handleSetHarnessOption()`, `HarnessMessageHandler.postHarnessStateSync()`, `HarnessMessageHandler.resolveTargetHarnessId()`) |
| `.ensureSession` | `(conversationId: string, requestedHarnessId?: HarnessId, options?: EnsureSessionOptions) -> Promise<ActiveSessionSnapshot>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleSelectHarness()`, `HarnessMessageHandler.handleSetHarnessOption()`, `HarnessMessageHandler.handleTestHarnessConnection()`) |
| `.sendPrompt` | `(conversationId: string, input: NormalizedTurnInput, options?: ...) -> Promise<{ turnId: string; messageId?: string }>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handlePromptSubmission()`) |
| `.cancelActiveTurn` | `(conversationId: string) -> Promise<void>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.cancelActiveTurnForImmediateSwitch()`, `HarnessMessageHandler.handleCancelActiveTurn()`) |
| `.resolveInteraction` | `(conversationId, requestId, resolution) -> Promise<void>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.cancelActiveTurnForImmediateSwitch()`, `HarnessMessageHandler.handleResolveAgentQuestion()`, `HarnessMessageHandler.handleResolveToolApproval()`) |
| `.setSessionOption` | `(conversationId: string, key: 'model' \| 'mode' \| 'effort' \| string, value: string \| boolean) -> Promise<void>` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleSetHarnessOption()`) |
| `.respawnConversationSession` | `(conversationId: string) -> Promise<ActiveSessionSnapshot>` | _internal / unused_ |
| `.restartAllSessions` | `() -> Promise<void>` | `src/extension.ts` (`activate()`) |
| `.flushActiveDeltaBuffer` | `(conversationId: string) -> void` | `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.activateConversation()`) |
| `.prepareShutdownSync` | `() -> void` | `src/extension.ts` (`deactivate()`) |
| `.awaitProcessExit` | `(timeoutMs?) -> Promise<void>` | `src/extension.ts` (`deactivate()`) |
| `.disposeConversationSession` | `(conversationId, reason?, options?) -> Promise<void>` | `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.commitPermanentDelete()`) |
| `.dispose` | `() -> Promise<void>` | _internal / unused_ |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `HARNESS_CONFIG`, `LOG_SCOPES`
  - `src/harness/arenaRunner.ts` — `ArenaProgressEvent`, `ArenaRunner`, `ArenaRunOptions`, `ArenaRunResult`
  - `src/harness/conversationHistoryTransfer.ts` — `buildConversationHistoryPayload`, `computeHistoryBudgetTokens`, `computeHistorySyncPlan`, `ConversationHistoryPayload`, `extractSubstantiveMessages`, `resolveModelContextWindowTokens`, `verifyPrefixIntegrity`
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`, `redactPayload`
  - `src/harness/promptContextTranslator.ts` — `extractAdditionalDirectories`, `formatPromptSentToHarness`
  - `src/stateStore/conversationSerializer.ts` — `computePrefixHash`, `formatToolPayloadPreview`
  - `src/stateStore/storage/pathSecurity.ts` — `computeWorkspaceRootsHash`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/harness/harnessRegistry.ts` — `HarnessRegistry`
  - `src/harness/harnessTypes.ts` — `ApprovalResolution`, `ConversationHarnessEvent`, `HarnessCapabilities`, `HarnessId`, `HarnessMcpServerConfig`, `HarnessSessionInfo`, `IHarnessAdapter`, `NormalizedHarnessEvent` *(+2 more)*
  - `src/stateStore/conversationStore.ts` — `ConversationStore`
  - `src/stateStore/messageStore.ts` — `MessageStore`, `ToolCallRecord`
  - `src/stateStore/storage/storageTypes.ts` — `PersistedHarnessSession`
- **External packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.EventEmitter`, `vscode.Disposable`, `vscode.workspace.workspaceFolders`.
- **Subprocesses & External I/O:** Indirectly owns child processes via pooled `IHarnessAdapter` instances and `ArenaRunner`; enforces a strict 1-process-per-conversation ceiling.
- **State & Storage:** Reads/updates `ConversationStore` (`getThread`, `updateThreadMetadata`, `upsertMessage`) and optionally mutates a caller-provided `MessageStore` (`createAssistantPlaceholder`, `appendMessageDelta`, `updateMessageTurnState`, `finalizeMessage`); keeps `pool` and `pendingHandoffs` in memory.
- **Workspace Trust & Approvals:** Inherits Workspace Trust command approval from `HarnessRegistry.createAdapter()`; forwards interactive tool-approval and agent-question responses via `resolveInteraction()`.
- **Lifecycle & Disposables:** Must be awaited via `await sessionManager.dispose()` in `deactivate()` (`src/extension.ts`) to cleanly terminate all pooled and Arena child processes.

## Error Handling
- **Throws:**
  - `ensureSession` throws if no available/enabled harness exists, if switching harnesses mid-turn, or if adapter creation/connection/session start fails (cleaning up partial adapter/subscription resources before rethrowing).
  - `sendPrompt` throws if a turn is already active or if `ensureSession` / `adapter.sendTurn` fails.
  - `setSessionOption` throws if no active pooled session exists for `conversationId`.
- **Surfaces to user:** Propagates errors to callers (`src/ui/sidePanel/harnessMessageHandler.ts`) and emits `NormalizedHarnessEvent` (`turn.completed` with `status: 'error'`, `harness.auth_required`, `harness.error`).
- **Logging:** Logs handoff digest sizes, session resume/fallback warnings, external directory references, idle evictions, and restart counts via always-on `HarnessDiagnosticsChannel`. Also passes lazy `() => ...` callbacks to `logger` (`LOG_SCOPES.HARNESS`) so outbound harness commands (`Harness <- sendTurn` with redacted prompt text/context summary at `info`; `setSessionOption`, `cancelTurn`, `resolveInteraction` at `debug`) and inbound normalized harness responses (`Harness -> turn.completed` with assembled `finalText`, `thoughts`, `toolCallCount`, and `usage` at `info`; coalesced `assistant.text.delta` / `assistant.thought.delta` in `flushDeltaBuffer` and all other `NormalizedHarnessEvent`s via `redactPayload` at `debug`) are evaluated and logged only when structured logging is active.

## Performance & Async Behaviour
- **~40 ms delta coalescing:** Accumulates high-frequency `assistant.text.delta` and `assistant.thought.delta` events per conversation into `PendingDeltaBuffer` and flushes on `HARNESS_CONFIG.DELTA_FLUSH_INTERVAL_MS` (`40 ms`) to prevent overwhelming webview `postMessage` and `MessageStore` writes.
- **Ordering barrier on flush:** Any non-delta event (`plan.updated`, `tool.*`, `diff.*`, `interaction.*`, `usage.updated`, `turn.completed`, or session disposal) immediately flushes buffered deltas before dispatching so event ordering remains exact.
- **Idle eviction:** Automatically tears down idle pooled processes after `config.idleTimeoutMs` (default `30 min` from `HARNESS_CONFIG.DEFAULT_IDLE_TIMEOUT_MS`), reclaiming RAM/child processes without losing persisted `externalSessionId`.

## Design Decisions (Why)
- **Prepend handoff digest on the wire turn only:** Keeps the user's visible chat bubble clean in `MessageStore` / `ConversationStore` while giving the newly selected harness full prior context.
- **Attach `pooled.activeTurn` after `sendTurn` returns:** Ensures `activeTurn` always holds the authoritative `turnId` returned by the adapter; adapters emitting synchronous events inside `sendTurn` still pass through `eventEmitter`, while streaming deltas/structured updates sync once `activeTurn` is bound.
- **Flush `thoughtDelta` before `textDelta` in `flushDeltaBuffer`:** Preserves natural reasoning-before-answer presentation when both thought and text chunks arrive within the same 40 ms window.

## Invariants & Gotchas
- **One pooled process per `conversationId`:** Switching harnesses always disposes the previous pooled session before creating the new one.
- **Pending handoff is single-use:** `pendingHandoffs.delete(conversationId)` executes before `await pooled.adapter.sendTurn(...)`; if `sendTurn` throws, the pending digest has already been consumed.
- **Fire-and-forget persistence on `turn.completed`:** `void this.conversationStore.upsertMessage(...)` runs asynchronously inside the synchronous `handleAdapterEvent` callback.
- **Tool update/diff correlation:** `tool.updated`, `tool.completed`, `diff.proposed`, and `diff.applied` only update `MessageStore` if a matching `toolCallId` was previously registered via `tool.started`.
- **`cancelActiveTurn` and `resolveInteraction` silently no-op** if no pooled session exists for `conversationId`.

## Change Coupling
- **Code siblings:** Tightly coupled to `NormalizedHarnessEvent` and `IHarnessAdapter` (`src/harness/harnessTypes.ts`), `HarnessRegistry` (`src/harness/harnessRegistry.ts`), `ConversationStore` (`src/stateStore/conversationStore.ts`), `MessageStore` (`src/stateStore/messageStore.ts`), `ZolariIdeMcpServer` (`src/harness/mcp/zolariIdeMcpServer.ts`), and side panel harness controllers (`src/ui/sidePanel/*`).
- **Constants:** Idle timeout (`DEFAULT_IDLE_TIMEOUT_MS`) and delta coalescing cadence (`DELTA_FLUSH_INTERVAL_MS`) live in `src/constants.ts` (`HARNESS_CONFIG`).
