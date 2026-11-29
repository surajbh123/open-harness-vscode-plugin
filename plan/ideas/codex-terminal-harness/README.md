# Codex Terminal Harness (`codex`) — Multi-Turn Stdio Demo

## What this does
This folder mirrors [antigravity-terminal-harness](../antigravity-terminal-harness) for the **OpenAI Codex CLI** (`@openai/codex`), providing two zero-dependency Node.js scripts:

### 1. Persistent `codex app-server` (Recommended — mirrors `agy` stream-json)
[temp-codex-test.js](./temp-codex-test.js) keeps **one persistent `codex app-server` process open** and drives multiple turns sequentially over `stdin`/`stdout` using JSON-RPC 2.0 (NDJSON):

1. Spawns `codex app-server`.
2. Completes the JSON-RPC handshake (`initialize` → `initialized`).
3. Calls `thread/start` with session-only `cwd`, `approvalPolicy`, and `sandbox` settings to get a shared `threadId`.
4. Sends a `turn/start` request for each user message on the same `threadId`.
5. Reads streaming NDJSON notifications from `stdout` (`item/agentMessage/delta`, `item/completed`, `thread/tokenUsage/updated`, `turn/completed`).
6. Waits for each turn's `turn/completed` notification before sending the next message, printing:
   - The agent's reply
   - The shared `threadId`
   - Per-turn and cumulative token usage (`input_tokens`, `cached_input_tokens`, `output_tokens`)
7. Closes `stdin` cleanly after all messages complete.

### 2. One-Shot `codex exec --json` + `resume` (Simpler alternative)
[temp-codex-exec-test.js](./temp-codex-exec-test.js) spawns `codex exec --json` on Turn 1 to capture `thread_id` from the `thread.started` event, then spawns `codex exec resume <thread_id> --json` for each follow-up turn. No JSON-RPC handshake required, at the cost of per-turn process startup overhead.

## Comparison with `agy`

| Aspect | `agy` (`stream-json`) | `codex app-server` | `codex exec --json` |
| --- | --- | --- | --- |
| Process model | 1 persistent process | 1 persistent process | 1 process per turn (`resume`) |
| Wire protocol | NDJSON events | JSON-RPC 2.0 over NDJSON | NDJSON events (stdout only) |
| Session ID | `conversation_id` | `threadId` | `thread_id` |
| Turn complete event | `result` | `turn/completed` | `turn.completed` |
| Cached tokens field | `cache_read_tokens` | `cachedInputTokens` | `cached_input_tokens` |
| Interactive approvals | Session `--settings` | Bidirectional JSON-RPC approval requests | `--sandbox` / `--full-auto` flags |

## Why this matters
- **Shared context:** Every turn runs in the same `threadId`, so follow-up messages remember earlier turns (e.g., recalling `JARVIS-42` and computing `84`).
- **Prompt caching:** Keeping the thread prefix intact lets subsequent turns hit cached tokens (`cached_input_tokens`).
- **Low latency:** `codex app-server` avoids CLI startup overhead between turns and supports bidirectional tool approvals (same protocol used by the official Codex VS Code extension).

## Prerequisites
Install and authenticate the Codex CLI if not already installed:
```bash
npm install -g @openai/codex
codex login
```

## How to run
Persistent `app-server` harness:
```bash
node plan/ideas/codex-terminal-harness/temp-codex-test.js
```

One-shot `exec` + `resume` harness:
```bash
node plan/ideas/codex-terminal-harness/temp-codex-exec-test.js
```
