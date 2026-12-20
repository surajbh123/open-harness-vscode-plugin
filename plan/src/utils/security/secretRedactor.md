---
source: src/utils/security/secretRedactor.ts
runtime: extension-host
layer: util
domain: core
tier: standard
status: active
stability: public-api
summary: Centralized secret redaction utility scrubbing PEM keys, JWTs, Bearer tokens, vendor API keys, URL basic auth, JSON secrets, .env assignments, and large base64 data URIs.
keywords: [secret-redaction, security, logging, diagnostics, jwt, pem, base64]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - redactSecrets
  - redactPayload
depends_on: []
used_by_count: 11
used_by:
  - src/harness/adapters/agyStreamJsonAdapter.ts
  - src/harness/adapters/claudeStreamJsonAdapter.ts
  - src/harness/adapters/cursorStreamJsonAdapter.ts
  - src/harness/adapters/gooseStreamJsonAdapter.ts
  - src/harness/adapters/vscodeLmAdapter.ts
  - src/harness/conversationHistoryTransfer.ts
  - src/harness/harnessDiagnosticsChannel.ts
  - src/harness/harnessSessionManager.ts
  - src/harness/jsonRpcStdioTransport.ts
  - src/stateStore/conversationSerializer.ts
doc_hash: e2394323f632
---

# `src/utils/security/secretRedactor.ts`

## Purpose
Centralizes regex-based secret redaction (`redactSecrets`, `redactPayload`) shared across harness diagnostics, side-panel dev logs, transcript persistence, and cross-harness handoffs.
- **Out of scope:** Log file sinks and output channels (`src/utils/logger/logger.ts`) and harness logging facade (`src/harness/harnessDiagnosticsChannel.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `redactSecrets(input)`: Pure string sanitizer that scrubs PEM private key blocks, HTTP `Bearer` tokens, URL basic-auth credentials (`https://user:pass@host`), JWTs, vendor API/token prefixes (`sk-...`, Stripe `sk_live_`/`rk_live_`/`pk_live_`, `AIza...`, `gh[pou]_`, `github_pat_`, `xox[baprs]-`, `AKIA...`, `npm_`, `pypi-`, SendGrid `SG.`), JSON credential fields, and `.env` `*_SECRET`/`*_PASSWORD`/`*_TOKEN`/`*_KEY` assignments.
- `redactPayload(payload)`: Applies `redactSecrets()` across `Error` stacks, strings, or JSON-serialized objects and collapses inline `data:...;base64,...` strings (>= 128 chars) into `[BASE64:<length> chars]`, falling back to `redactSecrets(String(payload))` on unserializable values.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `redactSecrets` | `(input: string) -> string` | `src/harness/conversationHistoryTransfer.ts` (`toHistoryTurnEntry()`); `src/harness/harnessDiagnosticsChannel.ts` (`HarnessDiagnosticsChannel.debug()`, `HarnessDiagnosticsChannel.error()`, `HarnessDiagnosticsChannel.info()`, `HarnessDiagnosticsChannel.logStderr()`, `HarnessDiagnosticsChannel.trace()`, `HarnessDiagnosticsChannel.warn()`); `src/stateStore/conversationSerializer.ts` (`buildLastMessagePreview()`, `computePrefixHash()`, `formatToolPayloadPreview()`, `sanitizeContextReferenceForDisk()`, `sanitizeMessageForDisk()`, `sanitizeToolCallForDisk()`, +1) |
| `redactPayload` | `(payload: unknown) -> unknown` | `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.handleStdoutLine()`, `AgyStreamJsonAdapter.sendTurn()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.handleStdoutLine()`, `ClaudeStreamJsonAdapter.writeJsonLine()`); `src/harness/adapters/cursorStreamJsonAdapter.ts` (`CursorStreamJsonAdapter.handleStdoutLine()`, `CursorStreamJsonAdapter.sendTurn()`); `src/harness/adapters/gooseStreamJsonAdapter.ts` (`GooseStreamJsonAdapter.handleStdoutLine()`, `GooseStreamJsonAdapter.sendTurn()`); `src/harness/adapters/vscodeLmAdapter.ts` (`VsCodeLmAdapter.sendTurn()`, `VsCodeLmAdapter.streamResponse()`); `src/harness/harnessDiagnosticsChannel.ts` (`HarnessDiagnosticsChannel.debug()`, `HarnessDiagnosticsChannel.error()`, `HarnessDiagnosticsChannel.info()`, `HarnessDiagnosticsChannel.trace()`, `HarnessDiagnosticsChannel.warn()`); *(+3 more files)* |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- None.
<!-- AUTO:DEPS:END -->

## Security
- **Secrets:** Never throws on circular or malformed payloads; ensures credentials are scrubbed before hitting disk logs or persisted transcripts.
