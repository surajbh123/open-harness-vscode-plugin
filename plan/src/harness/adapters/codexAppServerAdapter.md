---
source: src/harness/adapters/codexAppServerAdapter.ts
runtime: extension-host
layer: adapter
domain: harness
tier: full
status: active
stability: internal
summary: Native OpenAI Codex `app-server` bidirectional JSON-RPC 2.0 harness adapter supporting thread branching, rollback, mid-turn steering, approvals, and agent user-input requests.
keywords: [codex, app-server, harness-adapter, json-rpc, mid-turn-steer, approvals, rollback]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - CodexAppServerAdapter
depends_on:
  - src/constants.ts
  - src/harness/executableResolver.ts
  - src/harness/harnessTypes.ts
  - src/harness/jsonRpcStdioTransport.ts
  - src/harness/promptContextTranslator.ts
type_depends_on:
  - src/harness/harnessDiagnosticsChannel.ts
used_by_count: 2
used_by:
  - src/harness/harnessRegistry.ts
  - src/harness/index.ts
doc_hash: 3289786eac78
---

# `src/harness/adapters/codexAppServerAdapter.ts`

## Purpose
Native OpenAI Codex `app-server` bidirectional JSON-RPC 2.0 adapter (`codex app-server`) implementing `IHarnessAdapter` over `JsonRpcStdioTransport`. Supports thread lifecycle (`start`, `resume`, `fork`, `rollback`), live model discovery, mid-turn steering and interruption, granular item/reasoning streaming, token usage updates, and interactive command/file-change approvals plus structured user-input prompts.
- **Out of scope:** JSON-RPC stdio framing (`src/harness/jsonRpcStdioTransport.ts`), executable resolution (`src/harness/executableResolver.ts`), XML prompt wrapping (`src/harness/promptContextTranslator.ts`), and UI approval/question card rendering (`src/ui/sidePanel/harnessMessageHandler.ts`).

## Data Flow
`HarnessSessionManager` --> `CodexAppServerAdapter` --> `JsonRpcStdioTransport` (`codex app-server`) <--> `Codex CLI`
- **Outbound RPCs:** `initialize` + `initialized` (notification) -> `model/list` -> `thread/start` / `thread/resume` / `thread/fork` / `thread/rollback` (`thread/revert` fallback) -> `turn/start` (`timeoutMs: 0`) -> `turn/steer` / `turn/interrupt`.
- **Inbound notifications:** `item/agentMessage/delta`, `item/reasoning/{delta,summaryTextDelta,textDelta}`, `item/started`, `item/completed`, `thread/tokenUsage/updated`, `turn/completed` -> `NormalizedHarnessEvent`.
- **Inbound server requests:** `item/commandExecution/requestApproval`, `item/fileChange/requestApproval`, `item/tool/requestUserInput` -> suspended Promises resolved via `resolveInteraction()`.

## State Machine & Lifecycle
- **States:** `disconnected` -> `connected` (`initialize`/`initialized` + `model/list` done) -> `thread_active` (`sessionInfo.sessionId` populated) -> `turn_active` (`activeTurnId` set) -> `awaiting_interaction` (`pendingInteractions` holds deferred resolvers) -> `disposed`.
- **Transitions & Guards:**
  - All thread/turn RPCs call `requireTransport()` and throw if `connect()` has not run or the transport is no longer alive.
  - `setSessionOption()` updates local `sessionInfo` (`currentModelId`, `currentModeId`, `currentEffortId`) and re-emits `session.ready`; updated values take effect on the next `turn/start` call.
  - `turn/completed` notification clears `activeTurnId` and emits `turn.completed` (`success` | `cancelled` | `error`).
  - Unexpected process exit (`handleProcessExit`, when `!this.disposed`) clears `transport`, rejects all `pendingInteractions`, emits `turn.completed` (`status: 'error'`) if `activeTurnId` is set, and emits a fatal `harness.error` so `HarnessSessionManager` evicts the dead session.
  - `dispose()` marks `disposed = true`, rejects and clears `pendingInteractions`, clears `activeTurnId`, disposes `JsonRpcStdioTransport`, and disposes `eventEmitter`.

## Public Contract & References
### Behaviour & Side Effects
- `CodexAppServerAdapter.probe()`: Checks `codex` installation and version via `probeCommandVersion(config.command, ['--version'], 5000, { ...process.env, ...config.env })`.
- `CodexAppServerAdapter.connect(options)`: Merges `{ ...process.env, ...config.env, ...options.env }`, resolves the binary via `resolveExecutable(config.command, mergedEnv)` + `buildSpawnSpec` (default args `['app-server']`), spawns `JsonRpcStdioTransport` with `mergedEnv`, executes `initialize` (`clientInfo: { name: 'zolari', version: '0.1.0' }`) + `initialized` notification, queries `model/list` (continuing gracefully on failure), and returns full Codex capabilities (including `askUserQuestions`, `midTurnSteer`, `sessionFork`, `sessionRollback`, `imageInput`, `dynamicModels`, `dynamicModes`, `dynamicEffortLevels`).
- `CodexAppServerAdapter.startSession(config)`: Sends `thread/start` with `cwd`, `approvalPolicy` (default `'on-request'`), `sandbox: 'workspace-write'`, and optional `model` / `reasoningEffort`; stores thread ID and emits `session.ready`.
- `CodexAppServerAdapter.resumeSession(sessionId, config)` / `forkSession(sessionId)`: Calls `thread/resume` or `thread/fork`, updates `sessionInfo.sessionId`, and emits `session.ready`.
- `CodexAppServerAdapter.rollbackSession(sessionId, beforeTurnId)`: Calls `thread/rollback`, falling back to legacy `thread/revert` on error.
- `CodexAppServerAdapter.sendTurn(sessionId, input)`: Wraps prompt/context via `translateToXmlEnvelope()`, maps any local image references from `extractLocalImageReferences(input.attachedContext)` into `{ type: 'localImage', path }` entries alongside `{ type: 'text', text }` (path-only, zero base64), sends `turn/start` (`timeoutMs: 0`) with current `model`, `reasoningEffort`, and `approvalPolicy`, records `activeTurnId`, emits `turn.started`, and returns `{ turnId }`.
- `CodexAppServerAdapter.steerTurn(sessionId, turnId, text)` / `cancelTurn(sessionId, turnId?)`: Sends `turn/steer` (with `expectedTurnId`) or `turn/interrupt`.
- `CodexAppServerAdapter.resolveInteraction(requestId, resolution)`: Maps approval decisions (`allow_once` -> `'accept'`, `allow_session` -> `'acceptForSession'`, `deny` -> `'decline'`, `cancel_turn` -> `'cancel'`) or passes `{ answers }` for `question` prompts back to the awaiting JSON-RPC response.
- **Canonical option lists:** Exposes approval modes (`on-request`, `untrusted`, `on-failure`, `never`) and reasoning effort tiers (`low`, `medium`, `high`, `xhigh`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `CodexAppServerAdapter` | class (implements `IHarnessAdapter`) | `src/harness/harnessRegistry.ts` (`HarnessRegistry.instantiateAdapter()`) |
| `.constructor` | `(config: ResolvedHarnessConfig, diagnostics: HarnessDiagnosticsChannel)` | *constructed via `CodexAppServerAdapter`* |
| `.id` | `readonly HarnessId` | *implements `IHarnessAdapter`* |
| `.displayName` | `readonly string` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` |
| `.protocol` | `readonly HarnessProtocol` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` |
| `.onEvent` | `(listener: (event: NormalizedHarnessEvent) => void) -> vscode.Disposable` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.probe` | `() -> Promise<HarnessProbeResult>` | *via `IHarnessAdapter`*: `src/harness/harnessRegistry.ts` (`HarnessRegistry.discoverAll()`) |
| `.connect` | `(options: HarnessConnectOptions) -> Promise<HarnessCapabilities>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleTestHarnessConnection()`) |
| `.startSession` | `(config: HarnessSessionConfig) -> Promise<HarnessSessionInfo>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.resumeSession` | `(sessionId: string, config: HarnessSessionConfig) -> Promise<HarnessSessionInfo>` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.forkSession` | `(sessionId: string) -> Promise<HarnessSessionInfo>` | *implements `IHarnessAdapter`* |
| `.rollbackSession` | `(sessionId: string, beforeTurnId: string) -> Promise<void>` | *implements `IHarnessAdapter`* |
| `.setSessionOption` | `(_sessionId: string, key: 'model' \| 'mode' \| 'effort' \| string, value: string \| boolean) -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`, `HarnessSessionManager.setSessionOption()`) |
| `.sendTurn` | `(sessionId: string, input: NormalizedTurnInput) -> Promise<{ turnId: string }>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`) |
| `.steerTurn` | `(sessionId: string, turnId: string, text: string) -> Promise<void>` | *implements `IHarnessAdapter`* |
| `.cancelTurn` | `(sessionId: string, turnId?: string) -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.cancelActiveTurn()`, `HarnessSessionManager.disposeConversationSession()`) |
| `.resolveInteraction` | `(requestId: string, resolution: ApprovalResolution \| UserQuestionResolution) -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.resolveInteraction()`) |
| `.dispose` | `() -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.cancelAll()`, `ArenaRunner.runSingleSide()`); `src/harness/harnessRegistry.ts` (`HarnessRegistry.discoverAll()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.disposeConversationSession()`, `HarnessSessionManager.performEnsureSession()`, `HarnessSessionManager.prepareShutdownSync()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleTestHarnessConnection()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `HARNESS_CONFIG`
  - `src/harness/executableResolver.ts` — `buildSpawnSpec`, `probeCommandVersion`, `resolveExecutable`
  - `src/harness/harnessTypes.ts` — `AgentQuestionItem`, `ApprovalPromptOption`, `ApprovalResolution`, `createDefaultHarnessCapabilities`, `HarnessCapabilities`, `HarnessConnectOptions`, `HarnessId`, `HarnessOptionChoice` *(+9 more)*
  - `src/harness/jsonRpcStdioTransport.ts` — `JsonRpcIncomingRequest`, `JsonRpcNotification`, `JsonRpcStdioTransport`
  - `src/harness/promptContextTranslator.ts` — `extractLocalImageReferences`, `translateToXmlEnvelope`
- **Internal type-only dependencies:**
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`
- **External packages:** `crypto`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.EventEmitter`.
- **Subprocesses & External I/O:** Spawns persistent `codex app-server` child process over stdio JSON-RPC 2.0 via `JsonRpcStdioTransport` (`buildSpawnSpec` -> `shell: false`).
- **State & Storage:** In-memory only (`sessionInfo`, `activeTurnId`, `activeCwd`, `pendingInteractions`).
- **Workspace Trust & Approvals:** Passes `sandbox: 'workspace-write'` and selected `approvalPolicy` on `thread/start`; surfaces `item/commandExecution/requestApproval`, `item/fileChange/requestApproval`, and `item/tool/requestUserInput` as interactive cards.
- **Lifecycle & Disposables:** `dispose()` terminates the `codex app-server` subprocess and disposes `eventEmitter`.

## Error Handling
- **Throws:** Throws if `codex` is missing on `PATH`, transport is not connected, or RPCs (`initialize`, `thread/*`, `turn/*`) reject. Rejects unsupported server-to-client RPC methods with `Error('Unsupported client method: ...')`.
- **Surfaces to user:** `model/list` failures are logged as warnings and do not block `connect()`; turn errors arrive via `turn/completed` notifications (`status: 'error'`).
- **Logging:** Writes lifecycle and fallback warnings to `HarnessDiagnosticsChannel`.

## Security
- **Process / I/O hardening:** Resolves executable with `resolveExecutable()` + `buildSpawnSpec()` (`shell: false`). Configures `sandbox: 'workspace-write'` on new threads and defaults `approvalPolicy` to `'on-request'`.
- **Untrusted input:** Narrowly checks field types on all inbound notifications and server requests (`typeof ... === 'string'`, `Array.isArray(...)`); rejects unknown server-to-client methods.

## Performance & Async Behaviour
- `turn/start` uses `timeoutMs: 0` so multi-minute agent turns never hit the connection RPC timeout (`HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS`).
- `model/list` runs once during `connect()` and is non-fatal on timeout/error.

## Design Decisions (Why)
- **Rollback fallback (`thread/rollback` -> `thread/revert`):** Maintains compatibility across Codex `app-server` CLI versions where the rewind RPC method name changed.
- **Per-turn option forwarding:** `setSessionOption()` updates local state and attaches `model`, `reasoningEffort`, and `approvalPolicy` on each `turn/start` payload so option changes work cleanly without re-creating the thread.

## Invariants & Gotchas
- **Single active session state:** This adapter tracks one `sessionInfo` and `activeTurnId` at a time per instance (`HarnessSessionManager` isolates sessions or rebinds as needed).
- **Command vs. file-change approval options:** `item/commandExecution/requestApproval` offers 4 decisions (`Allow Once`, `Allow for Session`, `Deny`, `Cancel Turn`), whereas `item/fileChange/requestApproval` offers 2 (`Apply Change`, `Deny`).
- **Unexpected process exit fails active turns and triggers pool eviction:** `transport.onExit` delegates to `handleProcessExit()`, which (unless intentionally disposed) rejects pending interactions, fails `activeTurnId` with `turn.completed` (`status: 'error'`), and emits fatal `harness.error` so `HarnessSessionManager` evicts the dead session and subsequent selections reconnect cleanly.
- **Request ID namespacing:** Server request IDs are prefixed as `codex-req-<id>` in `pendingInteractions` to avoid collisions across adapters.

## Change Coupling
- **Code siblings:** Implements `IHarnessAdapter` (`src/harness/harnessTypes.ts`); defaults timeout via `HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS` (`src/constants.ts`); instantiated by `HarnessRegistry` (`src/harness/harnessRegistry.ts`).
