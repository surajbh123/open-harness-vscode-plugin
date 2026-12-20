---
source: src/harness/executableResolver.ts
runtime: extension-host
layer: util
domain: harness
tier: standard
status: active
stability: public-api
summary: Cross-platform CLI executable resolver, shell-free SpawnSpec builder that unwraps Windows npm .cmd shims to process.execPath, and bounded --version prober.
keywords: [executable-resolver, spawn-spec, windows-shims, pathext, shell-false, version-probe]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ExecutableLaunchKind
  - ResolvedExecutable
  - SpawnSpec
  - CommandVersionProbeResult
  - resolveExecutable
  - buildSpawnSpec
  - buildSpawnEnv
  - probeCommandVersion
depends_on:
  - src/constants.ts
  - src/utils/logger/logger.ts
used_by_count: 8
used_by:
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/adapters/agyStreamJsonAdapter.ts
  - src/harness/adapters/claudeStreamJsonAdapter.ts
  - src/harness/adapters/codexAppServerAdapter.ts
  - src/harness/adapters/cursorStreamJsonAdapter.ts
  - src/harness/adapters/gooseStreamJsonAdapter.ts
  - src/harness/index.ts
  - src/harness/jsonRpcStdioTransport.ts
doc_hash: 9f010a5dbfba
---

# `src/harness/executableResolver.ts`

## Purpose
Resolves external agent CLI commands against explicit paths or `PATH`/`PATHEXT`, converts them into `child_process.spawn` specifications guaranteed to run with `shell: false`, and probes CLI versions under a bounded timeout without invoking any LLM endpoint.
- **Out of scope:** Persistent child-process stdio framing (`src/harness/jsonRpcStdioTransport.ts`), harness config/preset management and Workspace Trust approval (`src/harness/harnessRegistry.ts`), and protocol-level auth/health checks (`src/harness/adapters/*`).

## Data Flow
`command string` --> `resolveExecutable(command, env)` --> `classifyResolvedPath()` (unwraps Windows npm `.cmd`/`.bat` shims or prefers sibling `.exe`/`.cmd` over `.ps1`) --> `buildSpawnSpec(resolved, args)` --> `SpawnSpec { command, args, shell: false, env? }` --> `buildSpawnEnv(spec, ...overrides)` --> `child_process.spawn()`

## Public Contract & References
### Behaviour & Side Effects
- `resolveExecutable(command, env?)`: Trims `command`, resolves explicit paths (containing `/` or `\`) via `path.resolve`, or searches `PATH` directories (stripping surrounding quotes) with Windows `PATHEXT` extensions (prioritizing `.exe`). Performs async `fs.stat` checks and, on Windows `.cmd`/`.bat` files, reads the shim file to detect and unwrap npm Node entrypoints (`node_modules/.../*.{js,cjs,mjs}`). For `.ps1` shims, checks for sibling `.exe`, `.cmd`, or `.bat` files and recursively classifies the first match.
- `buildSpawnSpec(resolved, args)`: Pure mapping from `ResolvedExecutable.kind` to `{ command, args, shell: false, env? }`:
  - `'node-script'` -> `process.execPath` with `['--import', WINDOWS_HIDE_PRELOAD_DATA_URL, resolved.nodeEntrypointPath, ...args]` on Windows (or `[resolved.nodeEntrypointPath, ...args]` elsewhere) and `env: { ELECTRON_RUN_AS_NODE: '1' }`. The inline `--import` ESM preload patches `node:child_process` (`spawn`, `spawnSync`, `execFile`, `execFileSync`) and calls `syncBuiltinESMExports()` so npm wrapper scripts (like `@openai/codex` and `@github/copilot`) default `windowsHide: true` instead of popping up visible Windows console/Terminal windows when spawning native `.exe` binaries.
  - `'cmd-shim'` -> `process.env.ComSpec || 'cmd.exe'` with `['/d', '/s', '/c', resolved.executablePath, ...args]`
  - `'ps1-shim'` -> `'powershell.exe'` with `['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', resolved.executablePath, ...args]`
  - `'direct'` -> `resolved.executablePath` with `[...args]`
- `buildSpawnEnv(spawnSpec, ...envOverrides)`: Layers `process.env` as the base, applies any caller-supplied `envOverrides` in order, and finally applies `spawnSpec.env` (guaranteeing `ELECTRON_RUN_AS_NODE=1` for `'node-script'` spawns even if a caller passes a partial env object).
- `probeCommandVersion(command, versionArgs = ['--version'], timeoutMs = 5000, env?)`: Merges `process.env` with `env` for `PATH` lookup, resolves the binary, spawns it with `shell: false`, `windowsHide: true`, `stdio: ['ignore', 'pipe', 'pipe']`, and `buildSpawnEnv(spec, env)`, enforces a timeout that kills hung processes, and returns `{ executablePath, version, error }` using the first non-empty line of `stdout` (falling back to `stderr`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ExecutableLaunchKind` | type | _local / re-exported_ |
| `ResolvedExecutable` | interface | `src/harness/adapters/gooseStreamJsonAdapter.ts` |
| `SpawnSpec` | interface | `src/harness/jsonRpcStdioTransport.ts` |
| `CommandVersionProbeResult` | interface | _local / re-exported_ |
| `resolveExecutable` | `(command: string, env?: NodeJS.ProcessEnv) -> Promise<ResolvedExecutable \| undefined>` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.connect()`); `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.connect()`); `src/harness/adapters/cursorStreamJsonAdapter.ts` (`CursorStreamJsonAdapter.sendTurn()`); `src/harness/adapters/gooseStreamJsonAdapter.ts` (`resolveGooseExecutable()`) |
| `buildSpawnSpec` | `(resolved: ResolvedExecutable, args: readonly string[]) -> SpawnSpec` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.connect()`); `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.connect()`); `src/harness/adapters/cursorStreamJsonAdapter.ts` (`CursorStreamJsonAdapter.sendTurn()`); `src/harness/adapters/gooseStreamJsonAdapter.ts` (`GooseStreamJsonAdapter.sendTurn()`) |
| `buildSpawnEnv` | `(spawnSpec: SpawnSpec, ...envOverrides: Array<NodeJS.ProcessEnv \| undefined>) -> NodeJS.ProcessEnv` | `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.spawnProcess()`); `src/harness/adapters/cursorStreamJsonAdapter.ts` (`CursorStreamJsonAdapter.sendTurn()`); `src/harness/adapters/gooseStreamJsonAdapter.ts` (`GooseStreamJsonAdapter.sendTurn()`); `src/harness/jsonRpcStdioTransport.ts` (`JsonRpcStdioTransport.constructor()`) |
| `probeCommandVersion` | `(command: string, versionArgs?: readonly string[], timeoutMs?: number, env?: NodeJS.ProcessEnv) -> Promise<CommandVersionProbeResult>` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.probe()`); `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.probe()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.probe()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.probe()`); `src/harness/adapters/cursorStreamJsonAdapter.ts` (`CursorStreamJsonAdapter.probe()`); `src/harness/adapters/gooseStreamJsonAdapter.ts` (`GooseStreamJsonAdapter.probe()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `LOG_SCOPES`
  - `src/utils/logger/logger.ts` — `logger`
- **External packages:** `child_process`, `fs/promises`, `path`
<!-- AUTO:DEPS:END -->

- **Subprocesses & External I/O:** Reads filesystem (`fs/promises.stat`, `fs/promises.readFile`) to locate executables and inspect `.cmd`/`.bat` npm shims; spawns short-lived version probe subprocesses via `child_process.spawn` with `shell: false`, `windowsHide: true`, and `stdio: ['ignore', 'pipe', 'pipe']`.
- **State & Storage:** Stateless; no caching or persisted state.

## Error Handling
- **Throws:** None of the exported functions throw for missing binaries, unreadable shims, or probe failures; `resolveExecutable` returns `undefined`, and `probeCommandVersion` resolves with `{ executablePath?, version?, error }`.
- **Surfaces to user:** Callers (adapters and `HarnessRegistry.discoverAll`) interpret `CommandVersionProbeResult` and log/surface status.
- **Logging:** Emits lazy `logger.debug` entries under `LOG_SCOPES.HARNESS` (`[resolver] ...`) for resolved binaries, shim classification (`kind` + unwrapped `nodeEntrypointPath`), missing binaries, and `--version` probe results, and `logger.warn` on probe timeouts or spawn errors.

## Security
- **Process / I/O hardening:** Every `SpawnSpec` enforces `shell: false` (typed as literal `false`) to eliminate shell metacharacter injection. Unwrapping Windows npm `.cmd` shims to `process.execPath` avoids `cmd.exe` argument parsing quirks (CVE-2024-27980 mitigation class) and keeps stdio pipes directly attached to Node.
- **Untrusted input:** Command strings from user or workspace configs are never interpolated into a shell command line; argument arrays are passed verbatim to `spawn`.

## Performance & Async Behaviour
- All filesystem probes are async (`fs/promises`), returning on the first matching `PATH` + `PATHEXT` entry.
- `probeCommandVersion` enforces a bounded timeout (default `5000 ms`) via `setTimeout`, kills the subprocess on expiry, and guards single resolution via a `settled` flag to prevent duplicate callbacks or timer leaks.

## Design Decisions (Why)
- **Unwrap npm `.cmd` shims to `process.execPath`:** On Windows, globally installed CLIs (e.g., `codex`, `claude`, `gemini`) are frequently npm `.cmd` wrappers; launching the underlying `.js`/`.cjs`/`.mjs` entrypoint directly with `process.execPath` avoids `cmd.exe` quoting bugs, hidden console flashes, and orphaned grandchildren on kill.
- **Prioritize `.exe` over `.cmd`/`.ps1`:** `getWindowsExtensions` always places `.exe` first even if `PATHEXT` orders `.cmd` or `.ps1` ahead, preferring native binaries whenever available.

## Invariants & Gotchas
- **Windows `PATH` / `PATHEXT` casing:** Reads both `env.PATH ?? env.Path` and `env.PATHEXT ?? env.PathExt` because Windows environment objects can vary in key capitalization.
- **`node-script` assumes `nodeEntrypointPath` is set:** `buildSpawnSpec` uses `resolved.nodeEntrypointPath!` when `kind === 'node-script'`, which is guaranteed only when constructed via `resolveExecutable`.
- **Non-zero exit codes in version probes:** Some CLIs print version text to `stderr` or exit non-zero; `probeCommandVersion` returns `firstLine` as `version` (if present) alongside `error` when `code !== 0`.
- **`process.execPath` in VS Code extension host:** Inside VS Code, `process.execPath` points to the Electron/Code executable (`Code.exe` on Windows), which launches the VS Code GUI instead of Node unless `ELECTRON_RUN_AS_NODE=1` is set and has no attached console (`CREATE_NO_WINDOW`). `buildSpawnSpec` attaches `env: { ELECTRON_RUN_AS_NODE: '1' }` plus a Windows `--import` preload hook on `'node-script'` specs (passed via `args` rather than `NODE_OPTIONS` so it does not leak to user subprocesses), and `buildSpawnEnv` layers `process.env` + caller overrides + `spawnSpec.env` so unwrapped npm shims run cleanly in Node mode without opening visible console windows.

## Examples
```ts
const resolved = await resolveExecutable('agy');
if (resolved) {
	const spec = buildSpawnSpec(resolved, ['acp', '--stdio']);
}
```

## Change Coupling
- **Code siblings:** Consumed by `src/harness/jsonRpcStdioTransport.ts` (`SpawnSpec`) and every subprocess-backed adapter under `src/harness/adapters/` (`acpHarnessAdapter.ts`, `codexAppServerAdapter.ts`, `claudeStreamJsonAdapter.ts`, `agyStreamJsonAdapter.ts`, `cursorStreamJsonAdapter.ts`).
