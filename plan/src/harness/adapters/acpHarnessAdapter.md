---
source: src/harness/adapters/acpHarnessAdapter.ts
runtime: extension-host
layer: adapter
domain: harness
tier: full
status: active
stability: internal
summary: Universal Agent Client Protocol (ACP v1) harness adapter over persistent JSON-RPC 2.0 stdio supporting native ACP CLIs, live session options, streaming updates, and IDE file/permission callbacks.
keywords: [acp, harness-adapter, json-rpc, stdio, streaming, permissions, fs-callbacks]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - AcpHarnessAdapter
depends_on:
  - src/harness/executableResolver.ts
  - src/harness/harnessTypes.ts
  - src/harness/jsonRpcStdioTransport.ts
  - src/harness/promptContextTranslator.ts
  - src/stateStore/storage/pathSecurity.ts
type_depends_on:
  - src/harness/harnessDiagnosticsChannel.ts
  - src/stateStore/messageStore.ts
used_by_count: 2
used_by:
  - src/harness/harnessRegistry.ts
  - src/harness/index.ts
doc_hash: 3e3119fcd5e0
---

# `src/harness/adapters/acpHarnessAdapter.ts`

## Purpose
Universal Agent Client Protocol (ACP v1) driver implementing `IHarnessAdapter` over persistent bidirectional JSON-RPC 2.0 stdio (`JsonRpcStdioTransport`). Connects Zolari to native ACP servers (`agy acp`, `copilot --acp`, `gemini --acp`, `opencode acp`), official ACP bridges, and custom user-configured ACP binaries using type-only imports from `@agentclientprotocol/sdk`.
- **Out of scope:** Low-level JSON-RPC line framing and subprocess management (`src/harness/jsonRpcStdioTransport.ts`), cross-platform executable resolution (`src/harness/executableResolver.ts`), prompt/context serialization (`src/harness/promptContextTranslator.ts`), and multi-conversation lifecycle orchestration (`src/harness/harnessSessionManager.ts`).

## Data Flow
`HarnessSessionManager` --> `AcpHarnessAdapter.connect()/startSession()/sendTurn()` --> `JsonRpcStdioTransport` (JSON-RPC 2.0 stdio) <--> `ACP CLI subprocess`
- **Outbound RPCs:** `initialize` -> `session/new` / `session/load` -> `session/set_config_option` (`session/set_mode` / `session/set_model` fallback) -> `session/prompt` (`timeoutMs: 0`) -> `session/cancel` (notification).
- **Inbound notifications & requests:** `session/update` notifications -> normalized `NormalizedHarnessEvent` stream; `session/request_permission` -> deferred `Promise` resolved by `resolveInteraction()`; `fs/read_text_file` -> open VS Code editor buffer or disk read.

## State Machine & Lifecycle
- **States:** `disconnected` -> `connected` (transport alive, `initialize` negotiated) -> `session_active` (tracked in `sessions` map) -> `turn_in_flight` (tracked per session in `activeTurns`) -> `awaiting_permission` (`pendingPermissions` holds deferred RPC resolvers) -> `disposed`.
- **Transitions & Guards:**
  - `connect()` is idempotent when `this.transport?.isAlive()` is true, returning cached `capabilities`.
  - All session/turn methods call `requireTransport()` and throw if the process is not alive.
  - Unexpected process exit (`handleProcessExit`, when `!this.disposed`) clears `transport`, rejects all `pendingPermissions`, emits `turn.completed` (`status: 'error'`) for every entry in `activeTurns`, clears both maps, and emits a fatal `harness.error` so `HarnessSessionManager` evicts the dead session.
  - `dispose()` marks `disposed = true`, rejects pending permission prompts, clears `sessions`/`activeTurns`/`pendingPermissions`, disposes `JsonRpcStdioTransport`, and disposes `eventEmitter`.

## Public Contract & References
### Behaviour & Side Effects
- `AcpHarnessAdapter.probe()`: Runs `probeCommandVersion(config.command, ['--version'], 5_000, env)` with merged `process.env` + `config.env` without invoking any LLM.
- `AcpHarnessAdapter.connect(options)`: Resolves binary via `resolveExecutable` + `buildSpawnSpec`, spawns `JsonRpcStdioTransport`, sends ACP `initialize` (`protocolVersion: 1`, `clientCapabilities: { fs: { readTextFile: true, writeTextFile: false }, terminal: false }`, `clientInfo: { name: 'zolari', title: 'Zolari', version: '0.0.1' }`), parses `agentCapabilities` into `HarnessCapabilities`, and stores advertised `authMethods` (including `_meta["terminal-auth"]`).
- `AcpHarnessAdapter.startSession(config)` / `resumeSession(sessionId, config)`: Calls `session/new` (passing `cwd`, serialized HTTP/stdio `mcpServers`, and optional `additionalDirectories`) or `session/load`. Parses legacy `models`/`modes` plus orthogonal `configOptions` (`model`, `mode`, `thought_level`/`effort`/`reasoning_effort`, supporting flat and grouped option lists), caches `HarnessSessionInfo` (including `configOptionIds`), emits `session.ready`, and emits `harness.auth_required` on auth RPC errors.
- `AcpHarnessAdapter.setSessionOption(sessionId, key, value)`: Prefers `session/set_config_option` using discovered `configOptionIds`; if that fails for `mode` or `model` (or no `configId` exists), falls back to legacy `session/set_mode` or `session/set_model`, then updates local cached session state and re-emits `session.ready`.
- `AcpHarnessAdapter.sendTurn(sessionId, input)`: Generates a UUID `turnId`, records explicitly user-attached `file`/`image` paths in `explicitlyAttachedPaths` for least-privilege read-only `fs/read_text_file` access, translates input via `translateToAcpContentBlocks` when `capabilities.embeddedContextBlocks` is true (else wraps via `translateToXmlEnvelope`), emits `turn.started`, and dispatches `session/prompt` asynchronously with `timeoutMs: 0` so `sendTurn()` returns `{ turnId }` immediately while streaming notifications flow; extracts optional `PromptResponse.usage` into `usage.updated` (normalizing `inputTokens` to total input tokens including `cachedReadTokens`/`cachedWriteTokens` when an agent reports them disjointly from `inputTokens`, using `totalTokens` disambiguation or `cached > input`) and emits `turn.completed` (`success` | `cancelled` | `error`) when the RPC settles.
- `AcpHarnessAdapter.cancelTurn(sessionId)`: Sends cooperative `session/cancel` JSON-RPC notification if transport is alive.
- `AcpHarnessAdapter.resolveInteraction(requestId, resolution)`: Resolves the pending `session/request_permission` Promise with `{ outcome: { outcome: 'selected', optionId } }` or `{ outcome: { outcome: 'cancelled' } }`; on `cancel_turn`, also triggers `cancelTurn(sessionId)`.
- **Inbound `session/update` translation:** Handles `agent_message_chunk` -> `assistant.text.delta` (extracting `text`, `resource_link`, embedded `resource`, and `image` blocks via `extractAcpContentDelta`), `agent_thought_chunk` -> `assistant.thought.delta`, `plan` -> `plan.updated`, `tool_call` -> `tool.started` (+ `diff.proposed`, extracting locations from `{ path }`, `{ uri }`, `{ filePath }`, `{ file_path }`, or string entries), `tool_call_update` -> `tool.updated` (+ `diff.proposed`) or `tool.completed` (+ `diff.applied`), `available_commands_update` -> `session.ready` with `slashCommands`, `current_mode_update` -> `session.ready`, `config_option_update` -> `session.ready`, and `usage_update` -> `usage.updated` (`turnUsage` when token counts are present, plus `contextWindow` + `costUsd`). Unknown `sessionUpdate` types are logged at debug level and ignored.
- **Inbound server requests:** Handles `session/request_permission` (emits `interaction.approval_requested` with `canModifyInput: false`) and `fs/read_text_file` (enforces workspace-folder containment or exact match against `explicitlyAttachedPaths` + `fs.realpath` symlink containment and blocks `.ssh`/`.aws`/`.gnupg` via `assertReadableWorkspaceFile()`, then serves unsaved VS Code editor buffers first, falling back to `fs.readFile` with 1-based `line` and `limit` slicing); throws JSON-RPC `-32601` for unsupported methods and `-32602` for denied paths.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `AcpHarnessAdapter` | class (implements `IHarnessAdapter`) | `src/harness/harnessRegistry.ts` (`HarnessRegistry.instantiateAdapter()`) |
| `.constructor` | `(config: ResolvedHarnessConfig, diagnostics: HarnessDiagnosticsChannel)` | *constructed via `AcpHarnessAdapter`* |
| `.id` | `readonly HarnessId` | *implements `IHarnessAdapter`* |
| `.displayName` | `readonly string` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` |
| `.protocol` | `readonly prop` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` |
| `.onEvent` | `(listener: (event: NormalizedHarnessEvent) => void) -> vscode.Disposable` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.probe` | `() -> Promise<HarnessProbeResult>` | *via `IHarnessAdapter`*: `src/harness/harnessRegistry.ts` (`HarnessRegistry.discoverAll()`) |
| `.connect` | `(options: HarnessConnectOptions) -> Promise<HarnessCapabilities>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleTestHarnessConnection()`) |
| `.startSession` | `(config: HarnessSessionConfig) -> Promise<HarnessSessionInfo>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.resumeSession` | `(sessionId: string, config: HarnessSessionConfig) -> Promise<HarnessSessionInfo>` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.setSessionOption` | `(sessionId: string, key: 'model' \| 'mode' \| 'effort' \| string, value: string \| boolean) -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`, `HarnessSessionManager.setSessionOption()`) |
| `.sendTurn` | `(sessionId: string, input: NormalizedTurnInput) -> Promise<{ turnId: string }>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`) |
| `.cancelTurn` | `(sessionId: string) -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.cancelActiveTurn()`, `HarnessSessionManager.disposeConversationSession()`) |
| `.resolveInteraction` | `(requestId: string, resolution: ApprovalResolution \| UserQuestionResolution) -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.resolveInteraction()`) |
| `.dispose` | `() -> Promise<void>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.cancelAll()`, `ArenaRunner.runSingleSide()`); `src/harness/harnessRegistry.ts` (`HarnessRegistry.discoverAll()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.disposeConversationSession()`, `HarnessSessionManager.performEnsureSession()`, `HarnessSessionManager.prepareShutdownSync()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleTestHarnessConnection()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/harness/executableResolver.ts` — `buildSpawnSpec`, `probeCommandVersion`, `resolveExecutable`
  - `src/harness/harnessTypes.ts` — `ApprovalDecision`, `ApprovalPromptOption`, `ApprovalResolution`, `createDefaultHarnessCapabilities`, `HarnessAuthMethod`, `HarnessCapabilities`, `HarnessConnectOptions`, `HarnessId` *(+11 more)*
  - `src/harness/jsonRpcStdioTransport.ts` — `JsonRpcIncomingRequest`, `JsonRpcRemoteError`, `JsonRpcStdioTransport`
  - `src/harness/promptContextTranslator.ts` — `translateToAcpContentBlocks`, `translateToXmlEnvelope`
  - `src/stateStore/storage/pathSecurity.ts` — `assertPathInsideRoot`, `isSensitivePath`
- **Internal type-only dependencies:**
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`
  - `src/stateStore/messageStore.ts` — `ToolCallKind`, `ToolCallLocation`, `ToolCallStatus`
- **External packages:** `crypto`, `fs/promises`, `path`, `vscode`
- **External type-only packages:** `@agentclientprotocol/sdk`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.EventEmitter`, `vscode.workspace.textDocuments` (for live unsaved buffer reads in `fs/read_text_file`).
- **Subprocesses & External I/O:** Spawns persistent ACP CLI binary over stdio JSON-RPC 2.0 via `JsonRpcStdioTransport` (`buildSpawnSpec` -> `shell: false`); reads workspace files via `fs/promises.readFile` on agent `fs/read_text_file` callbacks.
- **State & Storage:** In-memory only (`capabilities`, `authMethods`, `sessions`, `activeTurns`, `pendingPermissions`).
- **Workspace Trust & Approvals:** Advertises `fs.writeTextFile: false` and `terminal: false` in `initialize`; routes all agent `session/request_permission` requests to user approval cards before resolving the RPC.
- **Lifecycle & Disposables:** `dispose()` must be called to tear down the child process transport, reject hanging permission Promises, and dispose `vscode.EventEmitter`.

## Error Handling
- **Throws:** Throws `Error` when executable is missing on `PATH`, transport is disconnected (`requireTransport()`), or JSON-RPC calls (`initialize`, `session/new`, `session/load`, `session/set_*`) fail. Throws `JsonRpcRemoteError(-32601)` for unknown server-to-client methods.
- **Surfaces to user:** Converts `session/prompt` rejections and unexpected process exits into `turn.completed` (`status: 'error'`); detects JSON-RPC code `-32000` or `/auth|login|unauthenticated|sign in/i` error messages via `maybeEmitAuthRequired()` and emits `harness.auth_required` with terminal login command hints.
- **Logging:** Writes structured diagnostics to the injected `HarnessDiagnosticsChannel` (`info`, `debug`).

## Security
- **Untrusted input:** All inbound JSON-RPC notifications, server requests, and vendor extensions are narrowed defensively with `asRecord()` / `asString()` helpers; unknown update types are ignored.
- **Process / I/O hardening:** Uses `resolveExecutable()` + `buildSpawnSpec()` (`shell: false`). Declares `fs.writeTextFile: false` and `terminal: false` so agents cannot write arbitrary files or spawn host terminals through ACP client callbacks; `fs/read_text_file` enforces strict containment inside `vscode.workspace.workspaceFolders` (`assertPathInsideRoot` + `fs.realpath` symlink check), blocks `.ssh`/`.aws`/`.gnupg` via `isSensitivePath()`, and prefers open VS Code `file:` documents.
- **Secrets:** Auth flows delegate to terminal login commands (`_meta["terminal-auth"]` or `config.loginCommand`); no credentials are stored by the adapter.

## Performance & Async Behaviour
- `sendTurn()` fires `session/prompt` with `timeoutMs: 0` (no RPC timeout) and returns `{ turnId }` immediately so long-running agent turns stream incrementally without blocking the caller.
- Uses `import type ... with { 'resolution-mode': 'import' }` from `@agentclientprotocol/sdk` for zero runtime bundle overhead.
- `fs/read_text_file` matches open documents case-insensitively (`toLowerCase()`) for Windows path consistency before touching disk.

## Design Decisions (Why)
- **Type-only `@agentclientprotocol/sdk` import:** Keeps esbuild output lean and avoids ESM/CJS runtime issues while retaining strict ACP v1 wire typing.
- **Read-only client capabilities (`readTextFile: true`, `writeTextFile: false`, `terminal: false`):** Gives ACP agents accurate visibility into unsaved VS Code editor buffers while preventing unmediated host writes/shell callbacks outside the agent's own permission model.
- **Dual option-setter path (`session/set_config_option` -> legacy fallback):** Supports modern ACP `configOptions` while remaining compatible with older ACP servers that only implement `session/set_mode` / `session/set_model`.

## Invariants & Gotchas
- **Multiple sessions per process:** `sessions` and `activeTurns` are keyed by `sessionId`, allowing a single persistent ACP process to track concurrent or sequential sessions cleanly.
- **1-based line slicing in `fs/read_text_file`:** ACP `line` is 1-based (`startIdx = Math.max(0, (params.line ?? 1) - 1)`); passing `line` and `limit` both `undefined`/`null` returns the raw text without line-ending normalization.
- **Auth detection heuristic:** `maybeEmitAuthRequired()` matches both ACP error code `-32000` and regex `/auth|login|unauthenticated|sign in/i`; `terminalLoginCommand` prefers `_meta["terminal-auth"]` from `InitializeResponse` over `config.loginCommand`.
- **Platform quirks:** Case-insensitive `path.resolve(...).toLowerCase()` matching against `vscode.workspace.textDocuments` prevents drive-letter casing mismatches on Windows.

## Change Coupling
- **Code siblings:** Changes to `IHarnessAdapter` or `NormalizedHarnessEvent` in `src/harness/harnessTypes.ts` require matching updates here and across all other adapters in `src/harness/adapters/*`.
- **Protocol/Transport:** Relies on `JsonRpcStdioTransport` request/notification contracts in `src/harness/jsonRpcStdioTransport.ts` and content-block translation in `src/harness/promptContextTranslator.ts`.
