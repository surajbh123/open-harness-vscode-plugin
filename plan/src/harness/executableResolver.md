# `src/harness/executableResolver.ts`

## Purpose
Cross-platform CLI executable resolver and safe spawn builder that locates binaries on `PATH` / `PATHEXT` and spawns Windows `.exe`, `.cmd`/`.bat` npm shims, and `.ps1` shims without `shell: true` injection risks.

## Data Structures
- `ExecutableLaunchKind = 'direct' | 'node-script' | 'cmd-shim' | 'ps1-shim'`
- `ResolvedExecutable`: `{ originalCommand, executablePath, kind, nodeEntrypointPath? }`
- `SpawnSpec`: `{ command: string; args: string[]; shell: false }`
- `CommandVersionProbeResult`: `{ executablePath?: string; version?: string; error?: string }`

## Exports
- `resolveExecutable(command: string, env?: NodeJS.ProcessEnv): Promise<ResolvedExecutable | undefined>` — resolves explicit paths or searches `PATH` using `PATHEXT` (`.exe` prioritized on Windows). For Windows `.cmd`/`.bat` npm shims, inspects the shim to unwrap its underlying `node_modules/.../*.js` entrypoint so it can be launched directly with `process.execPath`. For `.ps1` shims, prefers sibling `.exe`/`.cmd`/`.bat` files when present.
- `buildSpawnSpec(resolved: ResolvedExecutable, args: readonly string[]): SpawnSpec` — builds a `child_process.spawn` spec with `shell: false` (direct binary, `process.execPath` + unwrapped JS entrypoint, `cmd.exe /d /s /c`, or `powershell.exe -NoProfile -ExecutionPolicy Bypass -File`).
- `probeCommandVersion(command: string, versionArgs?: readonly string[], timeoutMs?: number, env?: NodeJS.ProcessEnv): Promise<CommandVersionProbeResult>` — resolves the binary and runs `--version` under a bounded timeout (`5000ms` default) without calling any LLM endpoint.
