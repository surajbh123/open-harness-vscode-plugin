# `src/harness/adapters/acpHarnessAdapter.ts`

## Purpose
Universal Agent Client Protocol (ACP v1) driver implementing `IHarnessAdapter` over `JsonRpcStdioTransport`. Connects Zolari to any native ACP server (`agy acp`, `copilot --acp`, `gemini --acp`, `opencode acp`) or ACP bridge/custom binary using `import type` from `@agentclientprotocol/sdk` (zero runtime bundle bloat).

## API — `export class AcpHarnessAdapter implements IHarnessAdapter`
- `readonly id: HarnessId`, `readonly displayName: string`, `readonly protocol = 'acp'`
- `probe(): Promise<HarnessProbeResult>` — runs `probeCommandVersion(config.command)` without calling any LLM.
- `connect(options: HarnessConnectOptions): Promise<HarnessCapabilities>` — resolves executable via `resolveExecutable` + `buildSpawnSpec`, spawns `JsonRpcStdioTransport`, sends ACP `initialize` (`protocolVersion: 1`, `fs.readTextFile: true`), parses `InitializeResponse` into `HarnessCapabilities`, and stores advertised `authMethods` (including `_meta["terminal-auth"]`).
- `startSession(config: HarnessSessionConfig): Promise<HarnessSessionInfo>` — calls `session/new`, parses `models`, `modes`, and orthogonal `configOptions` (`model`, `mode`, `thought_level`/`effort`), emits `session.ready`, and emits `harness.auth_required` on auth errors.
- `resumeSession(sessionId, config): Promise<HarnessSessionInfo>` — calls `session/load` and emits `session.ready`.
- `setSessionOption(sessionId, key, value): Promise<void>` — prefers `session/set_config_option` using discovered `configOptionIds`, falling back to `session/set_mode` or `session/set_model`.
- `sendTurn(sessionId, input): Promise<{ turnId: string }>` — translates prompt/context via `translateToAcpContentBlocks` (or `translateToXmlEnvelope` when `embeddedContextBlocks` is false), emits `turn.started`, dispatches `session/prompt` (`timeoutMs: 0`), and emits `turn.completed` (`success` | `cancelled` | `error`) when the RPC settles.
- `cancelTurn(sessionId): Promise<void>` — sends `session/cancel` notification.
- `resolveInteraction(requestId, resolution): Promise<void>` — resolves pending `session/request_permission` requests (`selected` or `cancelled`, plus `session/cancel` on `cancel_turn`).
- `onEvent(listener): vscode.Disposable` — subscribes to normalized streaming events.
- `dispose(): Promise<void>` — rejects pending permission prompts, disposes `JsonRpcStdioTransport`, and disposes the event emitter.

## Inbound ACP Handlers
- **`session/update` notifications**: translates `agent_message_chunk`, `agent_thought_chunk`, `plan`, `tool_call`, `tool_call_update` (including `diff` content blocks), `available_commands_update`, `current_mode_update`, `config_option_update`, and `usage_update`; unknown update types are safely ignored for forward compatibility.
- **`session/request_permission` requests**: emits `interaction.approval_requested` and suspends until `resolveInteraction()` answers.
- **`fs/read_text_file` requests**: reads live content from open VS Code `vscode.workspace.textDocuments` first (exposing unsaved buffer edits), falling back to `fs.readFile` with optional 1-based `line` and `limit` slicing.
