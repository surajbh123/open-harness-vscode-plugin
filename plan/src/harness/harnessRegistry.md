# `src/harness/harnessRegistry.ts`

## Purpose
Manages built-in harness presets, machine-scoped `zolari.harnesses` user overrides, Workspace-Trust-gated `.zolari/harnesses.json` definitions, parallel non-LLM CLI & `vscode.lm` auto-discovery, login terminal launching, and `IHarnessAdapter` instantiation across all 6 supported wire protocols.

## Built-in Presets
- `antigravity` (`protocol: 'acp'`, `agy acp --stdio`)
- `copilot` (`protocol: 'acp'`, `copilot --acp`)
- `gemini` (`protocol: 'acp'`, `gemini --acp`)
- `opencode` (`protocol: 'acp'`, `opencode acp`)
- `claude` (`protocol: 'claude-stream-json'`, `claude -p --input-format stream-json --output-format stream-json --verbose --include-partial-messages --permission-prompt-tool stdio`)
- `codex` (`protocol: 'codex-app-server'`, `codex app-server`)
- `cursor` (`protocol: 'cursor-stream-json'`, `cursor-agent -p --output-format stream-json`)
- `vscode-lm` (`protocol: 'vscode-lm'`, built-in zero-CLI fallback via `vscode.lm`)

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
- `discoverAll(): Promise<readonly HarnessProbeResult[]>` — reloads configs, instantiates and probes all enabled harnesses in parallel across every supported protocol, caches results, and logs available/unavailable summaries to `"Zolari: Agent Harness"`.
- `createAdapter(harnessId: HarnessId): Promise<IHarnessAdapter>` — validates trust approval and instantiates the matching adapter (`AcpHarnessAdapter`, `VsCodeLmAdapter`, `CodexAppServerAdapter`, `ClaudeStreamJsonAdapter`, `AgyStreamJsonAdapter`, or `CursorStreamJsonAdapter`).
- `openLoginTerminal(harnessId: HarnessId): Promise<void>` — opens a VS Code terminal and runs the harness's configured login command.
