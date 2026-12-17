# `src/harness/arenaRunner.ts`

## Purpose
Parallel 2-harness comparison runner ("Arena Mode") that sends one prompt to two selected harnesses concurrently in read-only/plan isolation (`modeId: 'plan'`, auto-denying mutating approval prompts) to compare reasoning, speed, usage, and proposed diffs side-by-side without workspace collisions.

## Exports
- Types: `ArenaSide`, `ArenaSideResult`, `ArenaRunResult`, `ArenaProgressEvent`, `ArenaRunOptions`.
- `ArenaRunner`:
  - `onEvent(listener): vscode.Disposable`
  - `runComparison(options: ArenaRunOptions): Promise<ArenaRunResult>`
  - `cancelAll(): Promise<void>`
  - `dispose(): Promise<void>`
