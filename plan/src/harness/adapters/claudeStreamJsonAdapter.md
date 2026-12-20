---
source: src/harness/adapters/claudeStreamJsonAdapter.ts
runtime: extension-host
layer: adapter
domain: harness
tier: full
status: active
stability: internal
summary: Native Anthropic Claude Code bidirectional `stream-json` and control-protocol adapter supporting partial deltas, editable `can_use_tool` approvals, runtime option switches, and USD cost tracking.
keywords: [claude-code, stream-json, ndjson, harness-adapter, control-protocol, approvals, cost-tracking]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ClaudeStreamJsonAdapter
depends_on:
  - src/constants.ts
  - src/harness/executableResolver.ts
  - src/harness/harnessDiagnosticsChannel.ts
  - src/harness/harnessTypes.ts
  - src/harness/promptContextTranslator.ts
  - src/utils/logger/logger.ts
used_by_count: 2
used_by:
  - src/harness/harnessRegistry.ts
  - src/harness/index.ts
doc_hash: 210ffe92836e
---

# `src/harness/adapters/claudeStreamJsonAdapter.ts`

## Purpose
Native Anthropic Claude Code bidirectional NDJSON `stream-json` + control-protocol adapter implementing `IHarnessAdapter`. Spawns a persistent `claude -p --input-format stream-json --output-format stream-json --verbose --include-partial-messages --permission-prompt-tool stdio` process supporting partial text/thinking deltas, editable `can_use_tool` interactive approvals, runtime model/mode switching, USD cost accounting, and `--resume` / `--fork-session`.
- **Out of scope:** Executable discovery (`src/harness/executableResolver.ts`), XML context wrapping (`src/harness/promptContextTranslator.ts`), and UI approval cards with edited tool input (`src/ui/sidePanel/harnessMessageHandler.ts`).

## Data Flow
`HarnessSessionManager` --> `ClaudeStreamJsonAdapter` --(NDJSON `stdin`: `user`, `control_request`, `control_response`, `interrupt`)--> `claude` CLI subprocess --(NDJSON `stdout`: `system/init`, `stream_event`, `assistant`, `control_request`, `result`)--> `NormalizedHarnessEvent` --> `HarnessSessionManager`

## State Machine & Lifecycle
- **States:** `idle` -> `connected` (cwd/env stored, no process yet) -> `process_running` (spawned on `startSession`/`resumeSession`/`forkSession`) -> `turn_active` (`activeTurnId` set) -> `awaiting_approval` (`pendingControlRequests` tracks open `can_use_tool` IDs) -> `disposed`.
- **Transitions & Guards:**
  - `connect()` stores `cwd`/`env` and returns capabilities without spawning `claude`; actual process spawn happens lazily on `startSession()`, `resumeSession()`, `forkSession()`, or if `sendTurn()` detects no live child.
  - `spawnProcess()` always terminates any previous child via `killChild()` first.
  - On `result` frame or child `exit` while `activeTurnId` is set, clears `activeTurnId` and emits `turn.completed`.
  - `dispose()` clears `pendingControlRequests`, ends `stdin` and kills child, and disposes `eventEmitter`.

## Public Contract & References
### Behaviour & Side Effects
- `ClaudeStreamJsonAdapter.probe()`: Checks `claude` CLI availability and version via `probeCommandVersion(config.command, ['--version'], 5000, { ...process.env, ...config.env })`.
- `ClaudeStreamJsonAdapter.connect(options)`: Saves `cwd` and merged `env` and returns native Claude Code capabilities (including `canModifyToolInputOnApproval: true`, `costReportingUsd: true`, `sessionResume`, `sessionFork`, `dynamicSlashCommands`, `multiRootDirs`, `mcpServerInjection`).
- `ClaudeStreamJsonAdapter.startSession(config)` / `resumeSession(sessionId, config)` / `forkSession(sessionId)`: Spawns `claude` with default stream-json flags (unless overridden by `config.args`), conditionally appending `--model`, `--permission-mode`, `--resume <id>`, `--fork-session`, and repeated `--add-dir <dir>` flags, then emits `session.ready` with a provisional session ID until `system/init` confirms the real `session_id`.
- `ClaudeStreamJsonAdapter.setSessionOption(_sessionId, key, value)`: Sends a `control_request` frame over `stdin` with `subtype: 'set_model'` or `subtype: 'set_permission_mode'`, updates `sessionInfo`, and re-emits `session.ready`.
- `ClaudeStreamJsonAdapter.sendTurn(sessionId, input)`: Respawns if child is missing/killed, wraps prompt/context via `translateToXmlEnvelope()`, emits `turn.started`, writes `{"type":"user","message":{"role":"user","content":[{"type":"text","text":...}]}}` to `stdin`, and returns `{ turnId }`.
- `ClaudeStreamJsonAdapter.cancelTurn()`: Writes `{"type":"interrupt"}` to `stdin`.
- `ClaudeStreamJsonAdapter.resolveInteraction(requestId, resolution)`: For tracked `pendingControlRequests` with `resolution.kind === 'approval'`, writes `{"type":"control_response",...}` (`behavior: 'allow'` with optional `updatedInput`, or `behavior: 'deny'` with `message`); on `cancel_turn`, also writes `{"type":"interrupt"}` before sending the deny response.
- **Inbound NDJSON parsing (`handleStdoutLine`):**
  - `system` (`subtype: 'init'`): Captures real `session_id`, `model` (prepended to `models` if new), `permissionMode`, and `slash_commands`, emitting `session.ready`.
  - `stream_event` (`content_block_delta`): Emits `assistant.text.delta` (`text_delta`) and `assistant.thought.delta` (`thinking_delta`).
  - `assistant`: Scans `message.content` for `tool_use` blocks and emits `tool.started` with heuristically classified `ToolCallKind`.
  - `control_request` (`subtype: 'can_use_tool'`): Tracks `request_id` and emits `interaction.approval_requested` with `canModifyInput: true`.
  - `result`: Emits `usage.updated` (`inputTokens` normalized to `input_tokens + cache_read_input_tokens + cache_creation_input_tokens`, `cachedInputTokens`, `outputTokens`, `costUsd` from `total_cost_usd`) and `turn.completed` (`success` | `error`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ClaudeStreamJsonAdapter` | class (implements `IHarnessAdapter`) | `src/harness/harnessRegistry.ts` (`HarnessRegistry.instantiateAdapter()`) |
| `.constructor` | `(config: ResolvedHarnessConfig, diagnostics: HarnessDiagnosticsChannel)` | *constructed via `ClaudeStreamJsonAdapter`* |
| `.id` | `readonly HarnessId` | *implements `IHarnessAdapter`* |
| `.displayName` | `readonly string` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` |
| `.protocol` | `readonly HarnessProtocol` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` |
| `.onEvent` | `(listener: (event: NormalizedHarnessEvent) => void) -> vscode.Disposable` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.probe` | `() -> Promise<HarnessProbeResult>` | *via `IHarnessAdapter`*: `src/harness/harnessRegistry.ts` (`HarnessRegistry.discoverAll()`) |
| `.connect` | `(options: HarnessConnectOptions) -> Promise<HarnessCapabilities>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleTestHarnessConnection()`) |
| `.startSession` | `(config: HarnessSessionConfig) -> Promise<HarnessSessionInfo>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.resumeSession` | `(sessionId: string, config: HarnessSessionConfig) -> Promise<HarnessSessionInfo>` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.forkSession` | `(sessionId: string) -> Promise<HarnessSessionInfo>` | *implements `IHarnessAdapter`* |
| `.setSessionOption` | `(_sessionId: string, key: 'model' \| 'mode' \| 'effort' \| string, value: string \| boolean) -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`, `HarnessSessionManager.setSessionOption()`) |
| `.sendTurn` | `(sessionId: string, input: NormalizedTurnInput) -> Promise<{ turnId: string }>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`) |
| `.cancelTurn` | `(_sessionId: string, _turnId?: string) -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.cancelActiveTurn()`, `HarnessSessionManager.disposeConversationSession()`) |
| `.resolveInteraction` | `(requestId: string, resolution: ApprovalResolution \| UserQuestionResolution) -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.resolveInteraction()`) |
| `.dispose` | `() -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.cancelAll()`, `ArenaRunner.runSingleSide()`); `src/harness/harnessRegistry.ts` (`HarnessRegistry.discoverAll()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.disposeConversationSession()`, `HarnessSessionManager.performEnsureSession()`, `HarnessSessionManager.prepareShutdownSync()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleTestHarnessConnection()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/harness/executableResolver.ts` — `buildSpawnEnv`, `buildSpawnSpec`, `probeCommandVersion`, `resolveExecutable`
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`, `redactPayload`
  - `src/harness/harnessTypes.ts` — `ApprovalResolution`, `createDefaultHarnessCapabilities`, `HarnessCapabilities`, `HarnessConnectOptions`, `HarnessId`, `HarnessOptionChoice`, `HarnessProbeResult`, `HarnessProtocol` *(+8 more)*
  - `src/harness/promptContextTranslator.ts` — `translateToXmlEnvelope`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `child_process`, `crypto`, `string_decoder`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.EventEmitter`.
- **Subprocesses & External I/O:** Spawns `claude` directly via `child_process.spawn` (`stdio: ['pipe', 'pipe', 'pipe']`, `shell: false`, `windowsHide: true`) with UTF-8 `StringDecoder` NDJSON line buffering.
- **State & Storage:** In-memory only (`child`, `stdoutBuffer`, `cwd`, `env`, `activeTurnId`, `sessionInfo`, `pendingControlRequests`).
- **Workspace Trust & Approvals:** Passes `--permission-prompt-tool stdio` and routes `can_use_tool` control requests to inline Zolari approval cards (default permission mode `'default'`, supporting `acceptEdits`, `plan`, `auto`, `dontAsk`).
- **Lifecycle & Disposables:** `dispose()` ends `stdin`, kills the `claude` child process, clears `pendingControlRequests`, and disposes `eventEmitter`.

## Error Handling
- **Throws:** `spawnProcess()` throws if the `claude` binary cannot be resolved on `PATH`.
- **Surfaces to user:** Child `error` events emit fatal `harness.error`; unexpected child `exit` during an active turn emits `turn.completed` (`status: 'error'` on non-zero exit code); `result` frames with `is_error === true` or `subtype.startsWith('error')` emit `turn.completed` (`status: 'error'`).
- **Logging:** Forwards `stderr` chunks (`warn`), non-JSON `stdout` lines (`debug`), process errors (`error`), and exit status (`info`) to `HarnessDiagnosticsChannel`. Also passes lazy `() => ...` callbacks to `logger.debug` (`LOG_SCOPES.HARNESS`) with `redactPayload()` for outbound `Wire -> <type>` (in `writeJsonLine`) and inbound `Wire <- <type>` (in `handleStdoutLine`) NDJSON frames (evaluated only when structured logging is active).

## Security
- **Process / I/O hardening:** Uses `resolveExecutable(..., { ...process.env, ...this.env })` + `buildSpawnSpec()` + `buildSpawnEnv()` with `shell: false` and `windowsHide: true`; all CLI arguments are passed as array elements (never shell-interpolated).
- **Untrusted input:** Non-JSON lines on `stdout` are caught and ignored; JSON frame properties are type-checked before emitting events.
- **Tool approval control:** Supports `canModifyToolInputOnApproval: true`, allowing users to edit tool inputs before writing `updatedInput` back in `control_response`.

## Performance & Async Behaviour
- Streams UTF-8 stdout via `StringDecoder('utf8')` and splits on `\n` so multibyte characters split across buffer chunks never corrupt JSON frames.
- `sendTurn()` writes a single NDJSON line to `stdin` and returns `{ turnId }` immediately while streaming events arrive asynchronously.

## Design Decisions (Why)
- **Persistent process per session rather than per turn:** Using `--input-format stream-json --output-format stream-json` avoids CLI startup latency on follow-up turns and enables bidirectional `control_request`/`control_response` tool approvals and mid-turn `interrupt`.
- **Fallback default models (`sonnet`, `opus`, `haiku`):** Populates the model selector immediately before `system/init` arrives, then prepends the exact resolved model ID from `system/init` if not already listed.

## Invariants & Gotchas
- **Flag deduplication:** `--model` and `--permission-mode` are only appended if not already present in `this.config.args`, preventing duplicate CLI flags when users customize `zolari.harnesses`.
- **Silent write guard:** `writeJsonLine()` silently no-ops when `child.stdin` is missing or destroyed; `sendTurn()` guards against this by respawning if `!this.child || this.child.killed`.
- **Provisional vs. canonical `sessionId`:** `spawnProcess()` assigns a provisional `claude-<uuid>` ID until Claude Code emits its `system/init` frame with the authoritative `session_id` (needed for `--resume` and `--fork-session`).
- **Tool completion gap:** Claude Code's `assistant` frame emits `tool.started` for `tool_use` blocks; this adapter does not currently parse `user` `tool_result` frames into `tool.completed`.

## Change Coupling
- **Code siblings:** Implements `IHarnessAdapter` (`src/harness/harnessTypes.ts`); instantiated by `HarnessRegistry` (`src/harness/harnessRegistry.ts`) for `protocol: 'claude-stream-json'`; `updatedInput` approval editing is wired in `src/ui/sidePanel/harnessMessageHandler.ts`.
