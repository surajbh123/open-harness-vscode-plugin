# `src/harness/harnessRegistry.ts`

## Purpose
Manages built-in harness presets, machine-scoped `zolari.harnesses` user overrides, Workspace-Trust-gated `.zolari/harnesses.json` definitions, parallel non-LLM CLI auto-discovery, login terminal launching, and `IHarnessAdapter` instantiation.

## Built-in Presets (Phase 1 ACP-First Catalog)
- `antigravity` (`agy acp --stdio`)
- `copilot` (`copilot --acp`)
- `gemini` (`gemini --acp`)
- `opencode` (`opencode acp`)
- `claude` (`claude-agent-acp`)
- `codex` (`codex-acp`)

## Security & Workspace Trust
- Layer 2 (`zolari.harnesses`) reads `globalValue` only (enforced by `"scope": "machine"` in `package.json`).
- Layer 3 (`.zolari/harnesses.json`) is completely ignored when `vscode.workspace.isTrusted === false`.
- Unsafe full-auto/YOLO flags (`--dangerously-skip-permissions`, `--yolo`, `bypassPermissions`, `danger-full-access`) and modes are stripped from workspace configs.
- Before spawning any workspace-defined harness command, `ensureWorkspaceCommandApproved()` computes a SHA-256 hash of `{ id, command, args, env }`, checks `context.globalState` (`HARNESS_CONFIG.TRUSTED_COMMAND_HASHES_KEY`), and prompts for modal one-time user confirmation if not previously approved.

## API — `export class HarnessRegistry`
- `constructor(context: vscode.ExtensionContext, diagnostics: HarnessDiagnosticsChannel)`
- `reloadConfigs(): Promise<readonly ResolvedHarnessConfig[]>` — merges presets, user settings, and trusted workspace configs (expanding `${workspaceFolder}`).
- `getConfigs(): readonly ResolvedHarnessConfig[]` / `getConfig(harnessId): ResolvedHarnessConfig | undefined`
- `getCachedProbes(): readonly HarnessProbeResult[]`
- `discoverAll(): Promise<readonly HarnessProbeResult[]>` — reloads configs, probes all enabled harnesses in parallel, caches results, and logs available/unavailable summaries to `"Zolari: Agent Harness"`.
- `createAdapter(harnessId: HarnessId): Promise<IHarnessAdapter>` — validates trust approval and instantiates `AcpHarnessAdapter` for `protocol: 'acp'`.
- `openLoginTerminal(harnessId: HarnessId): Promise<void>` — opens a VS Code terminal and runs the harness's configured login command.
