# Antigravity Terminal Harness (`agy`) — Multi-Turn Stream-JSON Demo

## What this does
[temp-agy-test.js](./temp-agy-test.js) is a minimal, zero-dependency Node.js script that connects to the Antigravity CLI (`agy`) over stdio using streaming NDJSON (`--input-format stream-json --output-format stream-json`).

Instead of spawning a new `agy` process per prompt (which starts a new conversation every time), it keeps **one persistent `agy` process open** and sends multiple user turns sequentially over `stdin`:

1. Spawns `agy --input-format stream-json --output-format stream-json`.
2. Sends a `{"event":"user","message":{"content":"..."}}` JSON line for each message.
3. Reads NDJSON events from `stdout` (`init`, `step_update`, `result`).
4. Waits for each turn's `result` event before sending the next message, printing:
   - The agent's reply
   - The shared `conversation_id`
   - Per-turn and cumulative token usage (`input_tokens`, `cache_read_tokens`, `output_tokens`)
5. Closes `stdin` cleanly after all messages complete.

## Why this matters
- **Shared context:** Every turn runs in the same `conversation_id`, so follow-up messages remember earlier turns (e.g., recalling `JARVIS-42` and computing `84`).
- **Prompt caching:** Because the conversation prefix stays intact within a live session, subsequent turns hit cached tokens (`cache_read_tokens`).
- **Low latency:** Avoids CLI startup overhead between turns.

## How to run
```bash
node plan/ideas/antigravity-terminal-harness/temp-agy-test.js
```
