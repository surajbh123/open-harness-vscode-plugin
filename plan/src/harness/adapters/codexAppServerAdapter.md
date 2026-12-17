# `src/harness/adapters/codexAppServerAdapter.ts`

## Purpose
Native OpenAI Codex `app-server` bidirectional JSON-RPC 2.0 adapter (`codex app-server`) implementing `IHarnessAdapter` over `JsonRpcStdioTransport`.

## Exports
- `CodexAppServerAdapter` (`protocol: 'codex-app-server'`)

## Key Behavior
- `probe()`: checks `codex` availability and version via `probeCommandVersion()`.
- `connect()`: resolves `codex` safely (`resolveExecutable` + `buildSpawnSpec`, `shell: false`), performs `initialize` → `initialized`, and queries `model/list` to populate dynamic models alongside canonical modes (`on-request`, `untrusted`, `on-failure`, `never`) and reasoning effort levels (`low`, `medium`, `high`, `xhigh`).
- Thread lifecycle: `startSession` (`thread/start`), `resumeSession` (`thread/resume`), `forkSession` (`thread/fork`), `rollbackSession` (`thread/rollback` with `thread/revert` fallback).
- Turn control: `sendTurn` (`turn/start` with XML-wrapped context), `steerTurn` (`turn/steer`), `cancelTurn` (`turn/interrupt`).
- Notifications: maps `item/agentMessage/delta`, `item/reasoning/*`, `item/started`, `item/completed`, `thread/tokenUsage/updated`, and `turn/completed` to `NormalizedHarnessEvent`.
- Server-to-client requests: handles `item/commandExecution/requestApproval`, `item/fileChange/requestApproval`, and `item/tool/requestUserInput` via deferred Promises resolved by `resolveInteraction()`.
