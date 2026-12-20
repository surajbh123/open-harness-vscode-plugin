---
source: src/harness/adapters/gooseStreamJsonAdapter.ts
runtime: extension-host
layer: adapter
domain: harness
tier: full
status: active
stability: internal
summary: Goose CLI NDJSON adapter spawning `goose run --output-format stream-json` per turn with stdin prompt delivery, named session `--resume` continuity, and thinking/tool/usage normalization.
keywords: [goose, stream-json, ndjson, harness-adapter, per-turn-spawn, resume, stdin]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - GooseStreamJsonAdapter
depends_on:
  - src/constants.ts
  - src/harness/executableResolver.ts
  - src/harness/harnessDiagnosticsChannel.ts
  - src/harness/harnessTypes.ts
  - src/harness/promptContextTranslator.ts
  - src/utils/logger/logger.ts
type_depends_on:
  - src/stateStore/messageStore.ts
used_by_count: 2
used_by:
  - src/harness/harnessRegistry.ts
  - src/harness/index.ts
doc_hash: 43104b45eae6
---

# `src/harness/adapters/gooseStreamJsonAdapter.ts`

## Purpose
Goose CLI (`goose`, https://goose-docs.ai/) NDJSON adapter implementing `IHarnessAdapter` for `goose run --output-format stream-json`. Runs one headless CLI invocation per turn, delivers XML-wrapped prompts over `stdin` (`-i -`) to avoid OS argument length limits, maintains multi-turn session continuity via `--name <sessionId>` + `--resume`, and normalizes Goose streaming JSON events (`message`, `thinking`, `toolRequest`, `toolResponse`, `tool_call`, `tool_response`, `notification`, `complete`, `error`) into Zolari `NormalizedHarnessEvent` streams.
- **Out of scope:** Executable discovery (`src/harness/executableResolver.ts`), XML context wrapping (`src/harness/promptContextTranslator.ts`), interactive tool approvals (`goose run` runs non-interactively; interactive ACP mode is handled by `AcpHarnessAdapter` when configured with `protocol: 'acp'` and `args: ['acp']`).

## Data Flow
`HarnessSessionManager` --> `GooseStreamJsonAdapter.sendTurn()` --> `spawn('goose', ['run', '--output-format', 'stream-json', '--name', sessionId, ...flags, '-i', '-'])` + `stdin.end(textPayload)` --(NDJSON `stdout`: `message`, `toolRequest`/`toolResponse`, `notification`, `complete`, `error`)--> `NormalizedHarnessEvent` --> `HarnessSessionManager`

## State Machine & Lifecycle
- **States:** `idle` -> `connected` (`cwd`/`env` stored) -> `session_initialized` (`sessionInfo.sessionId` assigned a generated `zolari-<uuid>` session name on `startSession` or restored via `resumeSession`, `hasExistingSession` tracks whether `--resume` should be passed) -> `turn_running` (one child process active, `activeTurnId` set) -> `disposed`.
- **Transitions & Guards:**
  - `sendTurn()` terminates any lingering previous child via `killChild()` before spawning a fresh per-turn process.
  - `hasExistingSession` starts `false` in `startSession()`, starts `true` in `resumeSession()`, and flips to `true` after the first turn completes or spawns so follow-up turns resume the named Goose session.
  - A local `completedEmitted` boolean ensures `turn.completed` is emitted at most once per turn (either on a terminal `complete`/`session.complete`/`result`/`error` frame or on the fallback `child.on('exit')` handler).
  - `cancelTurn()` sends `SIGINT` to the active child process.
  - `dispose()` kills any active child process and disposes `eventEmitter`.

## Public Contract & References
### Behaviour & Side Effects
- `GooseStreamJsonAdapter.probe()`: Resolves `config.command` on `PATH` (falling back to standard Goose Desktop `resources/bin/goose` and `~/.local/bin/goose` locations when `command === 'goose'`) and checks version via `probeCommandVersion(..., ['--version'], 5_000, { ...process.env, ...config.env })`.
- `GooseStreamJsonAdapter.connect(options)`: Stores `cwd` and merged `env` and returns `{ streamingText: true, streamingThoughts: true, midTurnCancel: true, sessionResume: true }`.
- `GooseStreamJsonAdapter.startSession(config)`: Generates a unique named Goose session ID (`zolari-<uuid>`), resets `hasExistingSession = false`, stores optional `currentModelId`, and emits `session.ready`.
- `GooseStreamJsonAdapter.resumeSession(sessionId, config)`: Stores `sessionId`, sets `hasExistingSession = true` so subsequent `sendTurn()` calls pass `--name <sessionId> --resume`, and emits `session.ready`.
- `GooseStreamJsonAdapter.setSessionOption(_sessionId, key, value)`: Updates `currentModelId` when `key === 'model'` (forwarded as `--model <id>` on subsequent turns) and emits `session.ready`.
- `GooseStreamJsonAdapter.sendTurn(sessionId, input)`: Kills any prior child, wraps prompt/context via `translateToXmlEnvelope()`, resolves `goose` (via `PATH` or Goose Desktop/CLI fallback paths), builds argv (`run --output-format stream-json` or `config.args`, plus `--name <id>`, optional `--resume`, optional `--model <id>`, and `-i -` when no instruction flag is present), spawns with `stdio: ['pipe', 'pipe', 'pipe']`, writes `textPayload` to `stdin` and ends it, emits `turn.started`, and streams NDJSON lines.
- `GooseStreamJsonAdapter.cancelTurn()` / `resolveInteraction()` / `dispose()`: `cancelTurn` sends `SIGINT`; `resolveInteraction` is a no-op; `dispose` kills active child and disposes emitter.
- **Inbound NDJSON parsing (`handleStdoutLine`):**
  - `session.init` / `system`: Captures `session_id` into `sessionInfo.sessionId` if provided and emits `session.ready`.
  - `message` (wrapped `frame.message` or top-level `{ role, content }`):
    - Text blocks (`type: 'text'` or string `content` on `assistant` messages) -> `assistant.text.delta`.
    - Thinking blocks (`type: 'thinking' | 'redactedThinking'`) -> `assistant.thought.delta`.
    - `toolRequest` blocks -> classifies `ToolCallKind` (`command`, `edit`, `read`, `search`, `mcp`, `other`), extracts file locations, emits `tool.started`.
    - `toolResponse` blocks -> flattens text output blocks, emits `tool.completed` (`completed` | `failed`).
  - `tool_call` / `tool_response`: Supports flat Goose stream-json tool frames and emits `tool.started` / `tool.completed`.
  - `notification`: Logs extension/progress notifications at debug level to `HarnessDiagnosticsChannel`.
  - `complete` / `session.complete` / `result`: Extracts optional token usage (`total_tokens`, `input_tokens`, `output_tokens`, `cached_input_tokens`/`cache_read_input_tokens`, normalizing `inputTokens` to total input tokens when providers report cached tokens disjointly) and `cost_usd` into `usage.updated`, marks `hasExistingSession = true`, clears `activeTurnId`, emits `turn.completed`, and returns `true`.
  - `error`: Detects provider/API key auth errors and emits `harness.auth_required` (`goose configure`), clears `activeTurnId`, emits `turn.completed` (`status: 'error'`), and returns `true`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `GooseStreamJsonAdapter` | class (implements `IHarnessAdapter`) | `src/harness/harnessRegistry.ts` (`HarnessRegistry.instantiateAdapter()`) |
| `.constructor` | `(config: ResolvedHarnessConfig, diagnostics: HarnessDiagnosticsChannel)` | *constructed via `GooseStreamJsonAdapter`* |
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
  - `src/harness/executableResolver.ts` — `buildSpawnEnv`, `buildSpawnSpec`, `probeCommandVersion`, `ResolvedExecutable`, `resolveExecutable`
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`, `redactPayload`
  - `src/harness/harnessTypes.ts` — `ApprovalResolution`, `createDefaultHarnessCapabilities`, `HarnessCapabilities`, `HarnessConnectOptions`, `HarnessId`, `HarnessProbeResult`, `HarnessProtocol`, `HarnessSessionConfig` *(+6 more)*
  - `src/harness/promptContextTranslator.ts` — `translateToXmlEnvelope`
  - `src/utils/logger/logger.ts` — `logger`
- **Internal type-only dependencies:**
  - `src/stateStore/messageStore.ts` — `ToolCallKind`, `ToolCallLocation`
- **External packages:** `child_process`, `crypto`, `os`, `path`, `string_decoder`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.EventEmitter`.
- **Subprocesses & External I/O:** Spawns a fresh `goose` child process per turn via `child_process.spawn` (`stdio: ['pipe', 'pipe', 'pipe']`, `shell: false`, `windowsHide: true`), pipes `textPayload` to `stdin` and closes it, and parses `stdout` with a per-turn UTF-8 `StringDecoder`.
- **State & Storage:** In-memory only (`child`, `cwd`, `env`, `activeTurnId`, `hasExistingSession`, `sessionInfo`).
- **Lifecycle & Disposables:** `dispose()` kills any active child process and disposes `eventEmitter`.

## Error Handling
- **Throws:** `sendTurn()` throws if `goose` is not found on `PATH`.
- **Surfaces to user:** Invalid JSON lines on `stdout` are ignored; `error` frames, `complete`/`result` error statuses, or non-zero exit codes (except `SIGINT`) without a terminal frame emit `turn.completed` (`status: 'error'`). Provider/API-key errors also emit `harness.auth_required` with `goose configure`.
- **Logging:** Forwards `stderr` chunks as warnings to `HarnessDiagnosticsChannel` and logs lazy `() => redactPayload(...)` wire frames to `logger.debug` (`LOG_SCOPES.HARNESS`).

## Security
- **Process / I/O hardening:** Resolves binary via `resolveExecutable(..., { ...process.env, ...this.env })` + `buildSpawnSpec()` + `buildSpawnEnv()` and spawns with `shell: false` and `windowsHide: true`. Delivers prompt text over `stdin` (`-i -`) rather than CLI argv so prompts never expose sensitive context in OS process command lines or exceed Windows `CreateProcess` length limits.
- **Untrusted input:** Parses stdout NDJSON inside `try/catch` and defensively narrows all nested fields before emitting events.

## Performance & Async Behaviour
- Spawns one process per turn rather than holding an idle daemon; `sendTurn()` returns `{ turnId }` immediately after spawning and writing `stdin`, while stdout NDJSON events stream asynchronously.

## Design Decisions (Why)
- **Stdin delivery (`-i -`) instead of `-t <payload>`:** Goose natively supports reading instructions from `stdin` via `-i -`, avoiding the ~32 KB Windows command-line length ceiling when attaching workspace files and keeping prompt contents out of process argument lists.
- **Pre-assigned named sessions (`--name zolari-<uuid>` + `--resume`):** Goose tracks CLI runs by session name; assigning a deterministic name up front enables reliable multi-turn resume across per-turn spawns even if `stream-json` omits an init frame.

## Invariants & Gotchas
- **User message echo filtering:** Goose `stream-json` can emit `message` events with `role: "user"` (carrying prompt echoes or `toolResponse` blocks); text blocks are only emitted as `assistant.text.delta` when `role !== 'user'`, while `toolResponse` blocks are always processed regardless of `role`.
- **Flag deduplication:** `--name`, `--resume`, `--model`, and `-i` are only appended when the user's `config.args` does not already specify them.

## Change Coupling
- **Code siblings:** Implements `IHarnessAdapter` (`src/harness/harnessTypes.ts`); instantiated by `HarnessRegistry` (`src/harness/harnessRegistry.ts`) for `protocol: 'goose-stream-json'` and re-exported from `src/harness/index.ts`.
