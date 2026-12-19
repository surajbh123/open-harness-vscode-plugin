---
source: src/harness/arenaRunner.ts
runtime: extension-host
layer: service
domain: harness
tier: full
status: active
stability: public-api
summary: Runs a single prompt concurrently across two agent harnesses in read-only plan isolation with auto-denied mutating approvals for side-by-side Arena Mode comparisons.
keywords: [arena-mode, parallel-comparison, read-only-isolation, plan-mode, harness-runner]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ArenaSide
  - ArenaSideResult
  - ArenaRunResult
  - ArenaProgressEvent
  - ArenaRunOptions
  - ArenaRunner
depends_on: []
type_depends_on:
  - src/harness/harnessDiagnosticsChannel.ts
  - src/harness/harnessRegistry.ts
  - src/harness/harnessTypes.ts
  - src/stateStore/messageStore.ts
used_by_count: 3
used_by:
  - src/harness/harnessSessionManager.ts
  - src/harness/index.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
doc_hash: 902371f50752
---

# `src/harness/arenaRunner.ts`

## Purpose
Implements Zolari's parallel 2-harness comparison runner ("Arena Mode"), dispatching one `NormalizedTurnInput` concurrently to two ephemeral harness adapters in read-only/plan isolation so users can compare reasoning, latency, token usage, and proposed diffs side-by-side without colliding on workspace disk edits.
- **Out of scope:** Persistent single-conversation session pooling (`src/harness/harnessSessionManager.ts`), harness config/trust discovery (`src/harness/harnessRegistry.ts`), and side panel Arena comparison rendering (`src/ui/sidePanel/*`).

## Data Flow
```text
HarnessSessionManager.runArenaCompare(options) --> ArenaRunner.runComparison()
  ├── fire('arena.started')
  ├── Promise.all([runSingleSide('left'), runSingleSide('right')])
  │     each side: registry.createAdapter() --> connect() --> startSession({ modeId: 'plan' })
  │                --> (optional dynamic mode -> *plan*) --> sendTurn()
  │                --> onEvent: stream 'arena.delta', collect toolCalls/diffs/usage,
  │                             auto-deny 'interaction.approval_requested', resolve on 'turn.completed'
  │                --> fire('arena.side_completed') --> finally: adapter.dispose()
  └── fire('arena.completed') --> return ArenaRunResult { arenaId, left, right }
```

## State Machine & Lifecycle
- **States (per Arena run):** `starting` (`arena.started`) -> `streaming` (both `'left'` and `'right'` adapters registered in `activeAdapters`, emitting `arena.delta`) -> `side_completed` (each side emits `arena.side_completed` and disposes its adapter independently) -> `completed` (`arena.completed`) | `cancelled` (`cancelAll()` / `dispose()` tears down all `activeAdapters`).
- **Transitions & Guards:**
  - Each side creates a fresh ephemeral `IHarnessAdapter` (never reuses pooled sessions from `HarnessSessionManager`).
  - Both sides run independently inside `try / catch / finally`; an exception on one side produces an `ArenaSideResult` with `status: 'error'` without aborting the other side.
  - Every adapter is removed from `activeAdapters` and disposed in `finally`.

## Public Contract & References
### Behaviour & Side Effects
- `ArenaRunner.runComparison(options)`: Generates `arena-${crypto.randomUUID()}`, resolves `cwd` (`options.cwd ?? workspaceFolders[0] ?? process.cwd()`), emits `arena.started`, runs both sides in parallel via `Promise.all`, emits `arena.completed`, and returns `{ arenaId, left, right }`.
- `ArenaRunner.onEvent(listener)`: Subscribes to `ArenaProgressEvent` (`arena.started`, `arena.delta`, `arena.side_completed`, `arena.completed`).
- `ArenaRunner.cancelAll()`: Snapshots and clears `activeAdapters`, then disposes every running Arena adapter in parallel (ignoring teardown race errors).
- `ArenaRunner.dispose()`: Awaits `cancelAll()` and disposes the internal `vscode.EventEmitter`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ArenaSide` | type | _local / re-exported_ |
| `ArenaSideResult` | interface | _local / re-exported_ |
| `ArenaRunResult` | interface | `src/harness/harnessSessionManager.ts` |
| `ArenaProgressEvent` | type | `src/harness/harnessSessionManager.ts` |
| `ArenaRunOptions` | interface | `src/harness/harnessSessionManager.ts` |
| `ArenaRunner` | class | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager`, `HarnessSessionManager.constructor()`) |
| `.constructor` | `(registry: HarnessRegistry, diagnostics: HarnessDiagnosticsChannel)` | *constructed via `ArenaRunner`* |
| `.onEvent` | `(listener: (event: ArenaProgressEvent) => void) -> vscode.Disposable` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.onArenaEvent()`) |
| `.runComparison` | `(options: ArenaRunOptions) -> Promise<ArenaRunResult>` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.runArenaCompare()`) |
| `.cancelAll` | `() -> Promise<void>` | _internal / unused_ |
| `.dispose` | `() -> Promise<void>` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.prepareShutdownSync()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`
  - `src/harness/harnessRegistry.ts` — `HarnessRegistry`
  - `src/harness/harnessTypes.ts` — `HarnessId`, `IHarnessAdapter`, `NormalizedHarnessEvent`, `NormalizedTurnInput`
  - `src/stateStore/messageStore.ts` — `MessageUsageRecord`, `ToolCallRecord`
- **External packages:** `crypto`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.EventEmitter`, `vscode.Disposable`, `vscode.workspace.workspaceFolders`.
- **Subprocesses & External I/O:** Spawns two short-lived `IHarnessAdapter` instances per comparison run via `HarnessRegistry.createAdapter()`, terminating both processes as soon as their respective turns complete or `cancelAll()` is called.
- **State & Storage:** In-memory only (`activeAdapters` set and per-run transcript/metrics accumulators); does not mutate `ConversationStore` or `MessageStore`.
- **Workspace Trust & Approvals:** Inherits Workspace Trust verification from `HarnessRegistry.createAdapter()`; automatically denies every `interaction.approval_requested` event with `decision: 'deny'` and feedback `'Arena Mode runs in read-only comparison isolation.'`.
- **Lifecycle & Disposables:** Owned and disposed by `HarnessSessionManager.dispose()`.

## Error Handling
- **Throws:** `runComparison` does not throw on per-side adapter, connect, session, or turn failures; each side catches errors and returns an `ArenaSideResult` with `status: 'error'`, `errorMessage`, partial `text`/`thoughts`/`toolCalls`, and `durationMs`.
- **Surfaces to user:** Streams `arena.side_completed` and `arena.completed` events with `status` and `errorMessage` for UI display.
- **Logging:** Logs Arena comparison start (`arenaId`, `left`, `right`) to `HarnessDiagnosticsChannel` under scope `'arena'`.

## Security
- **Read-only workspace isolation:** Launches every Arena side with `startSession({ cwd, modeId: 'plan' })`, actively switches to any dynamically advertised mode whose ID contains `'plan'` when `capabilities.dynamicModes` is true, and auto-denies all interactive tool approvals so two concurrent agents cannot race to mutate workspace files or run destructive commands.

## Performance & Async Behaviour
- Executes both harnesses concurrently via `Promise.all`, tracking exact wall-clock `durationMs` per side (`Date.now() - startedAt`).
- Emits raw `assistant.text.delta` and `assistant.thought.delta` chunks immediately as `arena.delta` events (without the 40 ms coalescing used in `HarnessSessionManager`).
- Each side disposes its adapter in `finally` immediately upon finishing rather than waiting for the slower side.

## Design Decisions (Why)
- **Ephemeral adapters instead of pooled sessions:** Guarantees clean, isolated comparison baselines with no leftover session history or mode leakage from active chat threads.
- **Dual read-only enforcement (plan mode + auto-deny approvals):** Some harnesses do not expose a strict `plan` mode; auto-denying `interaction.approval_requested` provides a safety net against concurrent workspace edits.

## Invariants & Gotchas
- **Unanswered `interaction.question_requested`:** `runSingleSide` auto-denies `interaction.approval_requested` but does not automatically answer `interaction.question_requested`; an adapter waiting on a user question without timing out could hang until `cancelAll()` is invoked.
- **`finalText` fallback:** If an adapter emits no streaming `assistant.text.delta` events and only provides `event.finalText` on `turn.completed`, `runSingleSide` captures `event.finalText` as `text`.
- **`cancelAll()` during `runComparison`:** Disposing active adapters forces them to terminate; if an adapter does not emit `turn.completed` or reject `sendTurn` upon disposal, the inner promise in `runSingleSide` relies on the adapter emitting a terminal event or rejection on teardown.
- **No `tool.updated` handling:** `runSingleSide` tracks `tool.started`, `tool.completed`, and `diff.proposed`/`diff.applied`, omitting intermediate `tool.updated` mutations.

## Change Coupling
- **Code siblings:** Instantiated and exposed by `src/harness/harnessSessionManager.ts` (`runArenaCompare`, `onArenaEvent`, `dispose`); depends on `HarnessRegistry` (`src/harness/harnessRegistry.ts`), `NormalizedHarnessEvent` / `IHarnessAdapter` (`src/harness/harnessTypes.ts`), and `MessageUsageRecord` / `ToolCallRecord` (`src/stateStore/messageStore.ts`).
