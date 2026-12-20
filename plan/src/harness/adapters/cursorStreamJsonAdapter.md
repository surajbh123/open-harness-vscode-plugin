---
source: src/harness/adapters/cursorStreamJsonAdapter.ts
runtime: extension-host
layer: adapter
domain: harness
tier: full
status: active
stability: internal
summary: Optional Cursor Agent CLI NDJSON adapter spawning `cursor-agent -p --output-format stream-json` per turn with `--resume` continuity and tool-call event normalization.
keywords: [cursor-agent, stream-json, ndjson, harness-adapter, per-turn-spawn, resume]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - CursorStreamJsonAdapter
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
doc_hash: 1ac1305bb6fe
---

# `src/harness/adapters/cursorStreamJsonAdapter.ts`

## Purpose
Optional Cursor Agent CLI NDJSON adapter (`cursor-agent -p --output-format stream-json`) implementing `IHarnessAdapter`. Runs one headless CLI invocation per turn, maintaining multi-turn conversation continuity via `--resume <chatId>` and parsing `system/init`, `assistant`, `tool_call`, and `result` NDJSON events.
- **Out of scope:** Executable discovery (`src/harness/executableResolver.ts`), XML context wrapping (`src/harness/promptContextTranslator.ts`), and interactive tool approvals (not supported by `cursor-agent -p`).

## Data Flow
`HarnessSessionManager` --> `CursorStreamJsonAdapter.sendTurn()` --> `spawn('cursor-agent', ['-p', '--output-format', 'stream-json', ...flags, textPayload])` --(NDJSON `stdout`: `system/init`, `assistant`, `tool_call`, `result`)--> `NormalizedHarnessEvent` --> `HarnessSessionManager`

## State Machine & Lifecycle
- **States:** `idle` -> `connected` (`cwd`/`env` stored) -> `session_initialized` (`sessionInfo.sessionId` empty until first `system/init` or `result`, or pre-set via `resumeSession`) -> `turn_running` (one child process active, `activeTurnId` set) -> `disposed`.
- **Transitions & Guards:**
  - `sendTurn()` terminates any lingering previous child via `killChild()` before spawning a fresh per-turn process.
  - A local `completedEmitted` boolean ensures `turn.completed` is emitted at most once per turn (either on the `result` frame or on the fallback `child.on('exit')` handler if the process exits before emitting `result`).
  - `cancelTurn()` sends `SIGINT` to the active child process.
  - `dispose()` kills any active child process and disposes `eventEmitter`.

## Public Contract & References
### Behaviour & Side Effects
- `CursorStreamJsonAdapter.probe()`: Checks `cursor-agent` binary installation and version via `probeCommandVersion(config.command, ['--version'], 5000, { ...process.env, ...config.env })`.
- `CursorStreamJsonAdapter.connect(options)`: Stores `cwd` and merged `env` and returns `{ streamingText: true, midTurnCancel: true, sessionResume: true }`.
- `CursorStreamJsonAdapter.startSession(config)`: Resets `sessionInfo` (`sessionId: ''`, optional `currentModelId`) and emits `session.ready`.
- `CursorStreamJsonAdapter.resumeSession(sessionId, config)`: Stores `sessionId` so subsequent `sendTurn()` calls pass `--resume <sessionId>`, and emits `session.ready`.
- `CursorStreamJsonAdapter.setSessionOption(_sessionId, key, value)`: Updates `currentModelId` when `key === 'model'` (used as `--model <id>` on subsequent turns) and emits `session.ready`.
- `CursorStreamJsonAdapter.sendTurn(sessionId, input)`: Kills any prior child, wraps prompt/context via `translateToXmlEnvelope()` (prepending `input.historyTransfer.xmlEnvelope` when present), and enforces Windows argv safety (`<= 16 KB` inline positional arg; `> 16 KB` pipes the complete payload over `stdin` by default, or falls back to writing a redacted `<8hex>.xml` file inside `<storageRoot>/handoffs/` with 1-hour stale GC and cleanup on exit/dispose when `ZOLARI_CURSOR_HANDOFF_MODE === 'file'`). Resolves `cursor-agent`, emits `turn.started`, and streams NDJSON lines.
- `CursorStreamJsonAdapter.cancelTurn()` / `resolveInteraction()` / `dispose()`: `cancelTurn` sends `SIGINT`; `resolveInteraction` is a no-op; `dispose` kills active child and disposes emitter.
- **Inbound NDJSON parsing (`handleStdoutLine`):**
  - `system` (`subtype: 'init'`): Captures `session_id` / `chat_id` into `sessionInfo.sessionId` and emits `session.ready`.
  - `assistant`: Iterates `message.content` text blocks and emits `assistant.text.delta`.
  - `tool_call`: Classifies `shellToolCall` (`command`), `editToolCall` (`edit`), `readToolCall` (`read`), or `other`; emits `tool.started` or `tool.completed` (`subtype === 'completed'`).
  - `result`: Updates `sessionInfo.sessionId` if changed, extracts optional `frame.usage` / `total_cost_usd` into `usage.updated` (normalizing `inputTokens` to total input tokens when Anthropic-style `cache_read_input_tokens`/`cache_creation_input_tokens` or disjoint cache counts are reported), clears `activeTurnId`, emits `turn.completed` (`success` | `error`), and returns `true` to suppress duplicate completion on `exit`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `CursorStreamJsonAdapter` | class (implements `IHarnessAdapter`) | `src/harness/harnessRegistry.ts` (`HarnessRegistry.instantiateAdapter()`) |
| `.constructor` | `(config, diagnostics, handoffDirProvider?)` | *constructed via `CursorStreamJsonAdapter`* |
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
  - `src/harness/harnessTypes.ts` — `ApprovalResolution`, `createDefaultHarnessCapabilities`, `HarnessCapabilities`, `HarnessConnectOptions`, `HarnessId`, `HarnessProbeResult`, `HarnessProtocol`, `HarnessSessionConfig` *(+6 more)*
  - `src/harness/promptContextTranslator.ts` — `translateToXmlEnvelope`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `child_process`, `crypto`, `fs/promises`, `path`, `string_decoder`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.EventEmitter`.
- **Subprocesses & External I/O:** Spawns a fresh `cursor-agent` child process per turn via `child_process.spawn` (`stdio: ['ignore', 'pipe', 'pipe']`, `shell: false`, `windowsHide: true`) with per-turn UTF-8 `StringDecoder` NDJSON buffering.
- **State & Storage:** In-memory only (`child`, `cwd`, `env`, `activeTurnId`, `sessionInfo`).
- **Lifecycle & Disposables:** `dispose()` kills any active child process and disposes `eventEmitter`.

## Error Handling
- **Throws:** `sendTurn()` throws if `cursor-agent` is not found on `PATH`.
- **Surfaces to user:** Invalid JSON lines on `stdout` are ignored; `result` frames with `is_error === true` or `subtype === 'error'`, or non-zero exit codes (except `SIGINT`) without a prior `result` frame, emit `turn.completed` (`status: 'error'`).
- **Logging:** Forwards `stderr` chunks as warnings to `HarnessDiagnosticsChannel`. Also passes lazy `() => redactPayload(...)` callbacks to `logger.debug` (`LOG_SCOPES.HARNESS`) for outbound `Wire -> prompt` payloads (in `sendTurn`) and inbound `Wire <- <type>` NDJSON frames (in `handleStdoutLine`) (evaluated only when structured logging is active).

## Security
- **Process / I/O hardening:** Resolves binary via `resolveExecutable(..., { ...process.env, ...this.env })` + `buildSpawnSpec()` + `buildSpawnEnv()` and spawns with `shell: false`, `windowsHide: true`, and `stdin: 'ignore'`. Prompt payload is passed as a single argv element, avoiding shell metacharacter interpretation.
- **Untrusted input:** Parses stdout NDJSON inside `try/catch` and validates frame field types before emitting events.

## Performance & Async Behaviour
- Spawns one process per turn rather than holding an idle daemon; `sendTurn()` returns `{ turnId }` immediately after spawn while stdout NDJSON events stream asynchronously.

## Design Decisions (Why)
- **Per-turn process + `--resume <chatId>`:** Matches `cursor-agent -p`'s non-interactive CLI model while preserving multi-turn conversation memory once the first turn returns `session_id` / `chat_id`.

## Invariants & Gotchas
- **Command-line argument length limit on Windows:** Because `textPayload` (including XML-wrapped attached files) is passed as a positional CLI argument rather than over `stdin`, very large attached contexts can approach OS command-line length limits (`~32 KB` on Windows `CreateProcess`).
- **Deferred session ID discovery:** `startSession()` initializes `sessionId` to `''`; the canonical ID is populated only when the first turn emits `system/init` or `result` with `session_id` / `chat_id`.
- **Flag deduplication:** `--resume` and `--model` are only appended if not already present in `this.config.args`.

## Change Coupling
- **Code siblings:** Implements `IHarnessAdapter` (`src/harness/harnessTypes.ts`); instantiated by `HarnessRegistry` (`src/harness/harnessRegistry.ts`) for `protocol: 'cursor-stream-json'`.
