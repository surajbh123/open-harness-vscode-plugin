---
source: src/harness/adapters/agyStreamJsonAdapter.ts
runtime: extension-host
layer: adapter
domain: harness
tier: full
status: active
stability: internal
summary: Headless and remote-agent Antigravity NDJSON `stream-json` harness adapter complementing `agy acp` with persistent stdin/stdout framing and conversation resume.
keywords: [antigravity, agy, stream-json, ndjson, harness-adapter, remote-agent, headless]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - AgyStreamJsonAdapter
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
doc_hash: 9c9ab2803a64
---

# `src/harness/adapters/agyStreamJsonAdapter.ts`

## Purpose
Native Antigravity headless / `--remote-agent` NDJSON stream adapter (`agy --input-format stream-json --output-format stream-json`) implementing `IHarnessAdapter`. Complements `agy acp` (primary for interactive local IDE approvals) by supporting cloud `--remote-agent` sessions and headless batch pipelines.
- **Out of scope:** Interactive local ACP sessions with IDE file/permission callbacks (`src/harness/adapters/acpHarnessAdapter.ts`), Antigravity conversation metadata sync over Connect HTTP (`src/harness/adapters/antigravityMetadataSync.ts`), and executable resolution (`src/harness/executableResolver.ts`).

## Data Flow
`HarnessSessionManager` --> `AgyStreamJsonAdapter` --(NDJSON `stdin`: `{"event":"user","message":{"content":...}}`)--> `agy` CLI subprocess --(NDJSON `stdout`: `init`, `step_update`, `result`)--> `NormalizedHarnessEvent` --> `HarnessSessionManager`

## State Machine & Lifecycle
- **States:** `idle` -> `connected` (cwd/env recorded) -> `process_running` (spawned on `startSession`/`resumeSession`) -> `turn_active` (`activeTurnId` set) -> `disposed`.
- **Transitions & Guards:**
  - `connect()` stores `cwd` and `env` without spawning `agy`; `startSession()` and `resumeSession()` spawn the persistent NDJSON child process.
  - `sendTurn()` respawns the child process if `!this.child || this.child.killed`.
  - `cancelTurn()` sends `SIGINT` to the running child; if the process exits with `signal === 'SIGINT'` while `activeTurnId` is set, emits `turn.completed` with `status: 'cancelled'`.
  - `dispose()` calls `killChild()` (ends `stdin` + kills process) and disposes `eventEmitter`.

## Public Contract & References
### Behaviour & Side Effects
- `AgyStreamJsonAdapter.probe()`: Checks `agy` binary availability and version via `probeCommandVersion(config.command, ['--version'], 5000, { ...process.env, ...config.env })`.
- `AgyStreamJsonAdapter.connect(options)`: Stores `cwd`/`env` and returns `{ streamingText, streamingThoughts, midTurnCancel, sessionResume, dynamicModes, dynamicEffortLevels, multiRootDirs, contextWindowUsage, remoteExecution }`.
- `AgyStreamJsonAdapter.startSession(config)` / `resumeSession(sessionId, config)`: Spawns `agy` with default args `['--input-format', 'stream-json', '--output-format', 'stream-json']` (unless overridden by `config.args`), appending `--model`, `--mode`, `--effort`, `--conversation <id>`, and `--add-dir <dir>` flags when not already present, and emits `session.ready`.
- `AgyStreamJsonAdapter.setSessionOption(_sessionId, key, value)`: Updates `currentModelId`, `currentModeId`, or `currentEffortId` in `sessionInfo` and re-emits `session.ready` (takes effect on the next spawned process).
- `AgyStreamJsonAdapter.sendTurn(sessionId, input)`: Wraps prompt and context via `translateToXmlEnvelope()`, emits `turn.started`, writes `{"event":"user","message":{"content":textPayload}}\n` to `stdin`, and returns `{ turnId }`.
- `AgyStreamJsonAdapter.cancelTurn()`: Sends `SIGINT` to the active child process.
- `AgyStreamJsonAdapter.resolveInteraction()`: No-op because headless `agy stream-json` evaluates permissions statically via `--mode` / `--settings`.
- **Inbound NDJSON parsing (`handleStdoutLine`):**
  - `init`: Adopts authoritative `conversation_id` as `sessionInfo.sessionId` and emits `session.ready`.
  - `step_update`: Extracts `text_delta` -> `assistant.text.delta` and `thought_delta` / `thinking_delta` -> `assistant.thought.delta`.
  - `result`: Emits `usage.updated` (`inputTokens` normalized to `input_tokens + cache_read_tokens + cache_write_tokens`, `cachedInputTokens`, `output_tokens`) and `turn.completed` (`SUCCESS` -> `'success'`, `CANCELLED` -> `'cancelled'`, else `'error'`).
- **Canonical option lists:** Exposes execution modes (`plan`, `accept-edits` default, `auto`) and effort tiers (`low`, `medium` default, `high`, `xhigh`, `max`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `AgyStreamJsonAdapter` | class (implements `IHarnessAdapter`) | `src/harness/harnessRegistry.ts` (`HarnessRegistry.instantiateAdapter()`) |
| `.constructor` | `(config: ResolvedHarnessConfig, diagnostics: HarnessDiagnosticsChannel)` | *constructed via `AgyStreamJsonAdapter`* |
| `.id` | `readonly HarnessId` | *implements `IHarnessAdapter`* |
| `.displayName` | `readonly string` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` |
| `.protocol` | `readonly HarnessProtocol` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` |
| `.onEvent` | `(listener: (event: NormalizedHarnessEvent) => void) -> vscode.Disposable` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.probe` | `() -> Promise<HarnessProbeResult>` | *via `IHarnessAdapter`*: `src/harness/harnessRegistry.ts` (`HarnessRegistry.discoverAll()`) |
| `.connect` | `(options: HarnessConnectOptions) -> Promise<HarnessCapabilities>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleTestHarnessConnection()`) |
| `.startSession` | `(config: HarnessSessionConfig) -> Promise<HarnessSessionInfo>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.resumeSession` | `(sessionId: string, config: HarnessSessionConfig) -> Promise<HarnessSessionInfo>` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.setSessionOption` | `(_sessionId: string, key: 'model' \| 'mode' \| 'effort' \| string, value: string \| boolean) -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`, `HarnessSessionManager.setSessionOption()`) |
| `.sendTurn` | `(sessionId: string, input: NormalizedTurnInput) -> Promise<{ turnId: string }>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`) |
| `.cancelTurn` | `(_sessionId: string, _turnId?: string) -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.cancelActiveTurn()`, `HarnessSessionManager.disposeConversationSession()`) |
| `.resolveInteraction` | `(_requestId: string, _resolution: ApprovalResolution \| UserQuestionResolution) -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.resolveInteraction()`) |
| `.dispose` | `() -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.cancelAll()`, `ArenaRunner.runSingleSide()`); `src/harness/harnessRegistry.ts` (`HarnessRegistry.discoverAll()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.disposeConversationSession()`, `HarnessSessionManager.performEnsureSession()`, `HarnessSessionManager.prepareShutdownSync()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleTestHarnessConnection()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/harness/executableResolver.ts` — `buildSpawnEnv`, `buildSpawnSpec`, `probeCommandVersion`, `resolveExecutable`
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`, `redactPayload`
  - `src/harness/harnessTypes.ts` — `ApprovalResolution`, `createDefaultHarnessCapabilities`, `HarnessCapabilities`, `HarnessConnectOptions`, `HarnessId`, `HarnessOptionChoice`, `HarnessProbeResult`, `HarnessProtocol` *(+7 more)*
  - `src/harness/promptContextTranslator.ts` — `translateToXmlEnvelope`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `child_process`, `crypto`, `string_decoder`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.EventEmitter`.
- **Subprocesses & External I/O:** Spawns persistent `agy` process via `child_process.spawn` (`stdio: ['pipe', 'pipe', 'pipe']`, `shell: false`, `windowsHide: true`) with UTF-8 `StringDecoder` NDJSON framing.
- **State & Storage:** In-memory only (`child`, `stdoutBuffer`, `cwd`, `env`, `activeTurnId`, `sessionInfo`).
- **Workspace Trust & Approvals:** Non-interactive (`interactiveApprovals: false`); relies on static CLI `--mode` (`plan`, `accept-edits`, `auto`) rather than per-tool prompts.
- **Lifecycle & Disposables:** `dispose()` ends `stdin`, kills child process, and disposes `eventEmitter`.

## Error Handling
- **Throws:** `spawnProcess()` throws if `agy` cannot be resolved on `PATH`.
- **Surfaces to user:** Non-JSON stdout lines are silently ignored; non-zero exit (excluding `SIGINT`) during an active turn or non-`SUCCESS`/`CANCELLED` `result` status emits `turn.completed` with `status: 'error'`.
- **Logging:** Forwards `stderr` lines (`warn`) and process exit codes/signals (`info`) to `HarnessDiagnosticsChannel`. Also passes lazy `() => redactPayload(frame)` callbacks to `logger.debug` (`LOG_SCOPES.HARNESS`) for outbound `Wire -> user` and inbound `Wire <- <event>` NDJSON frames (evaluated only when structured logging is active).

## Security
- **Process / I/O hardening:** Uses `resolveExecutable(..., { ...process.env, ...this.env })` + `buildSpawnSpec()` + `buildSpawnEnv()` with `shell: false` and `windowsHide: true`; all CLI flags and directories are passed as argv elements without shell interpolation.
- **Untrusted input:** Parses stdout NDJSON inside `try/catch` and validates primitive types on every frame field before firing events.

## Performance & Async Behaviour
- Uses `StringDecoder('utf8')` over streamed stdout chunks so multibyte UTF-8 characters crossing chunk boundaries remain intact.
- `sendTurn()` writes immediately to `stdin` and returns `{ turnId }` without awaiting turn completion.

## Design Decisions (Why)
- **Dedicated stream-json adapter alongside `agy acp`:** Keeps local interactive IDE workflows on ACP (`AcpHarnessAdapter`) while enabling `--remote-agent` cloud execution and static headless runs (`remoteExecution: true`) through `agy`'s NDJSON mode.

## Invariants & Gotchas
- **Option changes do not restart a live child:** `setSessionOption()` updates `this.sessionInfo` and fires `session.ready`, but does not kill an already-running child; the new `--model`/`--mode`/`--effort` flags apply when a new process is spawned (e.g., after cancel/exit or on `startSession`/`resumeSession`).
- **Flag deduplication:** `--model`, `--mode`, `--effort`, and `--conversation` are skipped if already present in `this.config.args`.
- **Platform quirks (Windows `SIGINT`):** `cancelTurn()` sends `this.child.kill('SIGINT')`; on Windows Node child processes, `SIGINT` may terminate the process rather than interrupting a single turn, which the `exit` handler maps to `status: 'cancelled'` when `signal === 'SIGINT'`.

## Change Coupling
- **Code siblings:** Implements `IHarnessAdapter` (`src/harness/harnessTypes.ts`); instantiated by `HarnessRegistry` (`src/harness/harnessRegistry.ts`) for `protocol: 'agy-stream-json'`.
