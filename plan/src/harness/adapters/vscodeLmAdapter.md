---
source: src/harness/adapters/vscodeLmAdapter.ts
runtime: extension-host
layer: adapter
domain: harness
tier: standard
status: active
stability: internal
summary: Zero-CLI fallback harness adapter powered by VS Code's built-in Language Model API (`vscode.lm`) with in-memory conversation history and cancellation support.
keywords: [vscode-lm, harness-adapter, fallback, language-model, streaming, cancellation]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - VsCodeLmAdapter
depends_on:
  - src/constants.ts
  - src/harness/harnessDiagnosticsChannel.ts
  - src/harness/harnessTypes.ts
  - src/harness/promptContextTranslator.ts
  - src/utils/logger/logger.ts
used_by_count: 2
used_by:
  - src/harness/harnessRegistry.ts
  - src/harness/index.ts
doc_hash: 0def145c6f4d
---

# `src/harness/adapters/vscodeLmAdapter.ts`

## Purpose
Zero-CLI fallback harness adapter implementing `IHarnessAdapter` via VS Code's built-in Language Model API (`vscode.lm`), enabling out-of-the-box chat inside Zolari even when no external agent CLI binary is installed.
- **Out of scope:** External CLI subprocess spawning (`src/harness/adapters/acpHarnessAdapter.ts`, `codexAppServerAdapter.ts`, `*StreamJsonAdapter.ts`), context XML formatting (`src/harness/promptContextTranslator.ts`), and conversation persistence across reloads (`src/stateStore/conversationStore.ts`).

## Data Flow
`HarnessSessionManager` --> `VsCodeLmAdapter.sendTurn()` --> `translateToXmlEnvelope()` --> `model.sendRequest(history, {}, cts.token)` --> `assistant.text.delta` / `usage.updated` / `turn.completed` --> `HarnessSessionManager`

## Public Contract & References
### Behaviour & Side Effects
- `VsCodeLmAdapter.probe()`: Checks `vscode.lm.selectChatModels()`; returns `'missing'` when `vscode.lm` is absent, `'unauthenticated'` when zero models are returned, `'available'` (with model count string as `version`) when models exist, or `'error'` on exception.
- `VsCodeLmAdapter.connect()`: Calls `vscode.lm.selectChatModels()`, caches `availableModels`, selects the configured `defaults.model` (matching `id` or `family`) or first model, and reports `{ streamingText: true, midTurnCancel: true, dynamicModels, contextWindowUsage: true }`.
- `VsCodeLmAdapter.startSession(config)`: Generates a `vscode-lm-<uuid>` session ID, clears in-memory `history`, applies optional `config.modelId` override if found, and emits `session.ready`.
- `VsCodeLmAdapter.setSessionOption(_sessionId, key, value)`: Dynamically switches `selectedModelId` when `key === 'model'` matches a discovered model and re-emits `session.ready`.
- `VsCodeLmAdapter.sendTurn(sessionId, input)`: Wraps prompt and attached context via `translateToXmlEnvelope()`, appends a `LanguageModelChatMessage.User` entry to `history`, creates a `vscode.CancellationTokenSource`, emits `turn.started`, starts async `streamResponse()`, and returns `{ turnId }` immediately.
- `VsCodeLmAdapter.cancelTurn()` / `dispose()`: Cancels `activeCts`; `dispose()` also disposes `activeCts`, clears `history`, and disposes `eventEmitter`.
- `VsCodeLmAdapter.resolveInteraction()`: No-op because `vscode.lm` fallback mode runs read-only chat without tool execution or approval prompts.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `VsCodeLmAdapter` | class (implements `IHarnessAdapter`) | `src/harness/harnessRegistry.ts` (`HarnessRegistry.instantiateAdapter()`) |
| `.constructor` | `(config: ResolvedHarnessConfig, diagnostics: HarnessDiagnosticsChannel)` | *constructed via `VsCodeLmAdapter`* |
| `.id` | `readonly HarnessId` | *implements `IHarnessAdapter`* |
| `.displayName` | `readonly string` | *implements `IHarnessAdapter`* |
| `.protocol` | `readonly HarnessProtocol` | *implements `IHarnessAdapter`* |
| `.onEvent` | `(listener: (event: NormalizedHarnessEvent) => void) -> vscode.Disposable` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
| `.probe` | `() -> Promise<HarnessProbeResult>` | *via `IHarnessAdapter`*: `src/harness/harnessRegistry.ts` (`HarnessRegistry.discoverAll()`) |
| `.connect` | `(_options: HarnessConnectOptions) -> Promise<HarnessCapabilities>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleTestHarnessConnection()`) |
| `.startSession` | `(config: HarnessSessionConfig) -> Promise<HarnessSessionInfo>` | *via `IHarnessAdapter`*: `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`) |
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
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`, `redactPayload`
  - `src/harness/harnessTypes.ts` — `ApprovalResolution`, `createDefaultHarnessCapabilities`, `HarnessCapabilities`, `HarnessConnectOptions`, `HarnessId`, `HarnessOptionChoice`, `HarnessProbeResult`, `HarnessProtocol` *(+7 more)*
  - `src/harness/promptContextTranslator.ts` — `translateToXmlEnvelope`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `crypto`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.lm.selectChatModels`, `vscode.LanguageModelChat.sendRequest`, `vscode.LanguageModelChatMessage`, `vscode.CancellationTokenSource`, `vscode.CancellationError`, `vscode.EventEmitter`.
- **State & Storage:** In-memory only (`availableModels`, `selectedModelId`, `sessionId`, `history`, `activeCts`).
- **Lifecycle & Disposables:** Creates a per-turn `CancellationTokenSource` (disposed in `streamResponse`'s `finally` block and in `dispose()`) and owns a `vscode.EventEmitter` disposed in `dispose()`.

## Error Handling
- **Throws:** `connect()` throws if `vscode.lm` is unavailable or returns zero models; `sendTurn()` throws via `resolveActiveModel()` if no model is connected.
- **Surfaces to user:** Stream errors emit `turn.completed` with `status: 'error'` and the error message; `vscode.CancellationError` or `cts.token.isCancellationRequested` emits `status: 'cancelled'` (preserving partial text in `history` if non-empty).
- **Logging:** Logs connection summary (`modelCount`, `selectedModelId`) to `HarnessDiagnosticsChannel`. Also passes lazy `() => redactPayload(...)` callbacks to `logger.debug` (`LOG_SCOPES.HARNESS`) for outbound `Wire -> sendRequest` prompts and completed `Wire <- streamResponse` text (evaluated only when structured logging is active).

## Performance & Async Behaviour
- `sendTurn()` returns `{ turnId }` immediately while `streamResponse()` iterates `for await (const chunk of response.text)` asynchronously.
- `usage.updated` computes `turnUsage` (`inputTokens`, `outputTokens`) and `contextWindow` via `model.countTokens()` (with a deterministic `Math.ceil(text.length / 4)` fallback when unavailable).

## Invariants & Gotchas
- **Single active turn per adapter instance:** Only one `activeCts` is tracked on the adapter; starting a second concurrent turn without cancelling the first would overwrite `activeCts`.
- **No disk session resume:** `history` lives purely in memory and resets on every `startSession()` or `dispose()` call (`sessionResume` capability is `false`).
- **Token counting fallback:** `safeCountTokens()` uses `model.countTokens()` for both prompt and completion text, falling back to `Math.ceil(text.length / 4)` if a provider omits or rejects token counting.

## Change Coupling
- **Code siblings:** Implements `IHarnessAdapter` from `src/harness/harnessTypes.ts` and is instantiated by `HarnessRegistry` (`src/harness/harnessRegistry.ts`) for `protocol: 'vscode-lm'`.
