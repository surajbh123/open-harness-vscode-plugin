# `src/harness/harnessSessionManager.ts`

## Purpose
Orchestrates persistent agent harness sessions across conversations, enforcing at most one live child process per open conversation with idle eviction, ~40 ms streaming delta coalescing, crash/reload recovery via `resumeSession`, startup-flag respawn + `session/load`, and clean child-process teardown.

## Data Structures
- `ActiveSessionSnapshot`: `{ conversationId, harnessId, externalSessionId, capabilities, sessionInfo }`

## API — `export class HarnessSessionManager`
- `constructor(registry: HarnessRegistry, conversationStore: ConversationStore, diagnostics: HarnessDiagnosticsChannel)`
- `onEvent(listener): vscode.Disposable` — subscribes to coalesced `NormalizedHarnessEvent` emissions across all active sessions.
- `getActiveSession(conversationId): ActiveSessionSnapshot | undefined`
- `ensureSession(conversationId, requestedHarnessId?): Promise<ActiveSessionSnapshot>` — reuses a matching pooled session, rejects mid-turn harness switches, connects the target adapter, attempts `resumeSession(externalSessionId)` when recovering a persisted session on the same harness, persists `{ harnessId, externalSessionId }` to `ConversationStore`, and applies configured default model/mode/effort options.
- `sendPrompt(conversationId, input, options?): Promise<{ turnId: string; messageId?: string }>` — ensures a session, optionally creates a streaming assistant placeholder in `MessageStore`, sends the turn, coalesces `assistant.text.delta` / `assistant.thought.delta` chunks on a `40ms` timer (flushing immediately before structured tool/approval/completion events), and finalizes + persists the completed message into `ConversationStore`.
- `cancelActiveTurn(conversationId): Promise<void>`
- `resolveInteraction(conversationId, requestId, resolution): Promise<void>`
- `setSessionOption(conversationId, key, value): Promise<void>`
- `respawnConversationSession(conversationId): Promise<ActiveSessionSnapshot>` — disposes the current process, reloads `HarnessRegistry` settings, respawns with updated startup flags, and reloads the session via `session/load` when supported.
- `restartAllSessions(): Promise<void>` — disposes all pooled sessions and re-runs `registry.discoverAll()`.
- `disposeConversationSession(conversationId): Promise<void>` — flushes delta buffers, clears idle timer, unsubscribes, and disposes the adapter.
- `dispose(): Promise<void>` — disposes every active session and the event emitter on extension shutdown.
