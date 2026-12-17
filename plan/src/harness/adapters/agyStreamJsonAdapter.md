# `src/harness/adapters/agyStreamJsonAdapter.ts`

## Purpose
Headless / `--remote-agent` Antigravity NDJSON stream adapter (`agy --input-format stream-json --output-format stream-json`) implementing `IHarnessAdapter` alongside the primary interactive `agy acp` driver.

## Exports
- `AgyStreamJsonAdapter` (`protocol: 'agy-stream-json'`)

## Key Behavior
- `probe()`: checks `agy` availability and version via `probeCommandVersion()`.
- `connect()`: reports `{ streamingText, streamingThoughts, midTurnCancel, sessionResume, dynamicModes, dynamicEffortLevels, multiRootDirs, contextWindowUsage, remoteExecution }`.
- `startSession()` / `resumeSession()`: spawns `agy --input-format stream-json --output-format stream-json` (`shell: false`) with `--model`, `--mode`, `--effort`, `--conversation <id>`, and `--add-dir`.
- `sendTurn()`: writes `{"event":"user","message":{"content": ...}}` on `stdin` and parses `init`, `step_update` (`text_delta`, `thought_delta`), and `result` (usage + final response/status) frames.
- `cancelTurn()` / `dispose()`: sends `SIGINT` or terminates the child process cleanly.
