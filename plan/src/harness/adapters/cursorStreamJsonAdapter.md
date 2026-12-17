# `src/harness/adapters/cursorStreamJsonAdapter.ts`

## Purpose
Optional Cursor Agent CLI NDJSON adapter (`cursor-agent -p --output-format stream-json`) implementing `IHarnessAdapter` with `--resume <chatId>` multi-turn continuity.

## Exports
- `CursorStreamJsonAdapter` (`protocol: 'cursor-stream-json'`)

## Key Behavior
- `probe()`: checks `cursor-agent` availability and version via `probeCommandVersion()`.
- `sendTurn()`: spawns `cursor-agent -p --output-format stream-json` (`shell: false`, adding `--resume <sessionId>` and `--model <id>` when set) and parses `system/init`, `assistant`, `tool_call` (`readToolCall`, `editToolCall`, `shellToolCall`), and `result` NDJSON events.
- `cancelTurn()` / `dispose()`: cancels the active turn via `SIGINT` and cleans up process/emitter resources.
