# `src/harness/adapters/claudeStreamJsonAdapter.ts`

## Purpose
Native Anthropic Claude Code bidirectional `stream-json` + control-protocol adapter implementing `IHarnessAdapter`.

## Exports
- `ClaudeStreamJsonAdapter` (`protocol: 'claude-stream-json'`)

## Key Behavior
- `probe()`: checks `claude` availability and version via `probeCommandVersion()`.
- `startSession()` / `resumeSession()` / `forkSession()`: spawns `claude -p --input-format stream-json --output-format stream-json --verbose --include-partial-messages --permission-prompt-tool stdio` (`shell: false`), appending `--resume <id>`, `--fork-session`, `--model`, `--permission-mode`, and `--add-dir` as needed.
- Inbound NDJSON parsing (`handleStdoutLine`):
  - `system` (`init`): captures `session_id`, `model`, `permissionMode`, and `slash_commands`, emitting `session.ready`.
  - `stream_event` (`content_block_delta`): emits `assistant.text.delta` and `assistant.thought.delta`.
  - `assistant`: emits `tool.started` for `tool_use` blocks.
  - `control_request` (`can_use_tool`): emits `interaction.approval_requested` (`canModifyInput: true`) and awaits `resolveInteraction()`, writing `control_response` (`allow` with optional `updatedInput` or `deny`) to `stdin`.
  - `result`: emits `usage.updated` (including `total_cost_usd`) and `turn.completed`.
- Runtime controls: `setSessionOption` sends `control_request` (`set_model` / `set_permission_mode`), `cancelTurn` writes `{"type":"interrupt"}`.
