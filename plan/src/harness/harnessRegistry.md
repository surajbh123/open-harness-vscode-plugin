---
source: src/harness/harnessRegistry.ts
runtime: extension-host
layer: service
domain: harness
tier: full
status: active
stability: public-api
summary: Manages 9 built-in harness presets, machine-scoped zolari.harnesses overrides, Workspace-Trust-gated .zolari/harnesses.json configs, parallel CLI discovery, and adapter instantiation.
keywords: [harness-registry, presets, workspace-trust, command-approval, discovery, adapter-factory, configuration]
manifest_refs:
  - contributes.configuration: zolari.harnesses
  - capabilities.untrustedWorkspaces: restrictedConfigurations
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - HarnessRegistry
depends_on:
  - src/constants.ts
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/adapters/agyStreamJsonAdapter.ts
  - src/harness/adapters/claudeStreamJsonAdapter.ts
  - src/harness/adapters/codexAppServerAdapter.ts
  - src/harness/adapters/cursorStreamJsonAdapter.ts
  - src/harness/adapters/gooseStreamJsonAdapter.ts
  - src/harness/adapters/vscodeLmAdapter.ts
type_depends_on:
  - src/harness/harnessDiagnosticsChannel.ts
  - src/harness/harnessTypes.ts
  - src/stateStore/storage/index.ts
used_by_count: 8
used_by:
  - src/extension.ts
  - src/harness/arenaRunner.ts
  - src/harness/harnessSessionManager.ts
  - src/harness/index.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
  - src/ui/sidePanel/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 540f94b61b48
---

# `src/harness/harnessRegistry.ts`

## Purpose
Manages Zolari's 3-layer agent harness configuration table (built-in presets, machine-scoped user settings, and Workspace-Trust-gated repository configs), performs parallel non-LLM CLI/`vscode.lm` auto-discovery, opens interactive login terminals, and instantiates protocol-specific `IHarnessAdapter` drivers after verifying command trust.
- **Out of scope:** Persistent session pooling and turn orchestration (`src/harness/harnessSessionManager.ts`), executable path resolution (`src/harness/executableResolver.ts`), and individual wire-protocol drivers (`src/harness/adapters/*`).

## Data Flow
```text
Layer 1: BUILTIN_HARNESS_PRESETS (9 presets)
  + Layer 2: vscode.workspace.getConfiguration('zolari').inspect('harnesses').globalValue
  + Layer 3: <workspaceRoot>/.zolari/harnesses.json (ONLY if vscode.workspace.isTrusted)
    --> reloadConfigs() [expands ${workspaceFolder}, strips forbidden workspace flags/modes]
    --> resolvedConfigs Map<HarnessId, ResolvedHarnessConfig>
      ├── discoverAll() --> parallel adapter.probe() + adapter.dispose() --> cachedProbes
      ├── createAdapter(id) --> ensureWorkspaceCommandApproved() [SHA-256 modal gate] --> instantiateAdapter()
      └── openLoginTerminal(id) --> vscode.window.createTerminal() + sendText()
```

## Public Contract & References
### Behaviour & Side Effects
- **Built-in presets (9):**
  - `antigravity` (`acp`: `agy acp --stdio`; login `agy acp --login`)
  - `copilot` (`acp`: `copilot --acp`; login `copilot login`)
  - `gemini` (`acp`: `gemini --acp`; login `gemini`)
  - `opencode` (`acp`: `opencode acp`; login `opencode auth login`)
  - `claude` (`claude-stream-json`: `claude -p --input-format stream-json --output-format stream-json --verbose --include-partial-messages --permission-prompt-tool stdio`; login `claude login`)
  - `codex` (`codex-app-server`: `codex app-server`; login `codex login`)
  - `cursor` (`cursor-stream-json`: `cursor-agent -p --output-format stream-json`; login `cursor-agent login`)
  - `goose` (`goose-stream-json`: `goose run --output-format stream-json`; login `goose configure`)
  - `vscode-lm` (`vscode-lm`: zero-CLI built-in fallback)
- `HarnessRegistry.reloadConfigs()`: Rebuilds `resolvedConfigs` across all 3 layers, normalizing unknown keys to `custom:<key>`, substituting `${workspaceFolder}` in `command`, `args`/`extraArgs`, `env` values, and `cwd`, and stripping forbidden permission-bypass flags/modes from workspace entries.
- `HarnessRegistry.discoverAll()`: Calls `reloadConfigs()`, instantiates a temporary adapter for every enabled config, runs `adapter.probe()` in parallel via `Promise.all` (always calling `adapter.dispose()` in `finally`), updates `cachedProbes`, and logs available/unavailable summaries to `"Zolari: Agent Harness"`.
- `HarnessRegistry.createAdapter(harnessId)`: Lazily calls `reloadConfigs()` if empty, validates that the harness exists and is enabled, blocks spawning external CLI harnesses (`protocol !== 'vscode-lm'`) when `!vscode.workspace.isTrusted`, enforces `ensureWorkspaceCommandApproved(config)` when `config.source === 'workspace'`, and instantiates the matching adapter (`AcpHarnessAdapter`, `VsCodeLmAdapter`, `CodexAppServerAdapter`, `ClaudeStreamJsonAdapter`, `AgyStreamJsonAdapter`, `CursorStreamJsonAdapter`, or `GooseStreamJsonAdapter`).
- `HarnessRegistry.openLoginTerminal(harnessId)`: Verifies `vscode.workspace.isTrusted` for external CLIs, safely quotes each command/arg token via `quoteShellToken()`, opens a VS Code terminal titled `"Zolari Login: <displayName>"`, and executes the quoted login command.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `HarnessRegistry` | class | `src/extension.ts` (`activate()`); `src/harness/arenaRunner.ts` (`ArenaRunner`, `ArenaRunner.constructor()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager`, `HarnessSessionManager.constructor()`); `src/ui/sidePanel/conversationMessageHandler.ts`; `src/ui/sidePanel/harnessMessageHandler.ts`; `src/ui/sidePanel/index.ts`; *(+1 more files)* |
| `.constructor` | `(context, diagnostics, workspaceStorageService?)` | *constructed via `HarnessRegistry`* |
| `.reloadConfigs` | `() -> Promise<readonly ResolvedHarnessConfig[]>` | `src/extension.ts` (`activate()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.respawnConversationSession()`) |
| `.getConfigs` | `() -> readonly ResolvedHarnessConfig[]` | `src/extension.ts` (`activate()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.pickDefaultHarnessId()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.buildHarnessSummaryList()`, `HarnessMessageHandler.resolveTargetHarnessId()`) |
| `.getConfig` | `(harnessId: HarnessId) -> ResolvedHarnessConfig \| undefined` | `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`, `HarnessSessionManager.sendPrompt()`, `HarnessSessionManager.touchIdleTimer()`); `src/ui/sidePanel/conversationMessageHandler.ts` (`ConversationMessageHandler.toSummaryView()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.getHarnessDisplayName()`, `HarnessMessageHandler.handleTestHarnessConnection()`); `src/ui/sidePanel/sidePanelProvider.ts` (`ZolariSidePanelProvider.constructor()`) |
| `.getCachedProbes` | `() -> readonly HarnessProbeResult[]` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.pickDefaultHarnessId()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.buildHarnessSummaryList()`, `HarnessMessageHandler.resolveTargetHarnessId()`) |
| `.discoverAll` | `() -> Promise<readonly HarnessProbeResult[]>` | `src/extension.ts` (`activate()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.restartAllSessions()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleRefreshHarnesses()`) |
| `.createAdapter` | `(harnessId: HarnessId) -> Promise<IHarnessAdapter>` | `src/harness/arenaRunner.ts` (`ArenaRunner.runSingleSide()`); `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.performEnsureSession()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleTestHarnessConnection()`) |
| `.openLoginTerminal` | `(harnessId: HarnessId) -> Promise<void>` | `src/extension.ts` (`activate()`); `src/ui/sidePanel/harnessMessageHandler.ts` (`HarnessMessageHandler.handleTriggerHarnessLogin()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `HARNESS_CONFIG`
  - `src/harness/adapters/acpHarnessAdapter.ts` — `AcpHarnessAdapter`
  - `src/harness/adapters/agyStreamJsonAdapter.ts` — `AgyStreamJsonAdapter`
  - `src/harness/adapters/claudeStreamJsonAdapter.ts` — `ClaudeStreamJsonAdapter`
  - `src/harness/adapters/codexAppServerAdapter.ts` — `CodexAppServerAdapter`
  - `src/harness/adapters/cursorStreamJsonAdapter.ts` — `CursorStreamJsonAdapter`
  - `src/harness/adapters/gooseStreamJsonAdapter.ts` — `GooseStreamJsonAdapter`
  - `src/harness/adapters/vscodeLmAdapter.ts` — `VsCodeLmAdapter`
- **Internal type-only dependencies:**
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`
  - `src/harness/harnessTypes.ts` — `HarnessConfigEntry`, `HarnessId`, `HarnessProbeResult`, `IHarnessAdapter`, `ResolvedHarnessConfig`
  - `src/stateStore/storage/index.ts` — `WorkspaceStorageService`
- **External packages:** `crypto`, `fs/promises`, `path`, `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.workspace.getConfiguration('zolari').inspect('harnesses')`, `vscode.workspace.isTrusted`, `vscode.workspace.workspaceFolders`, `vscode.window.showWarningMessage` (`{ modal: true }`), `vscode.window.createTerminal`.
- **Subprocesses & External I/O:** Reads `<workspaceRoot>/.zolari/harnesses.json` via `fs/promises.readFile`; delegates CLI `--version` probes and process spawning to instantiated adapters; runs interactive CLI login commands in a VS Code integrated terminal.
- **State & Storage:** Persists approved workspace command SHA-256 hashes in `context.globalState` under `HARNESS_CONFIG.TRUSTED_COMMAND_HASHES_KEY` (`'zolari.harness.trustedCommandHashes'`); holds `resolvedConfigs` and `cachedProbes` in memory.
- **Workspace Trust & Approvals:** Blocks spawning external CLI harnesses (`protocol !== 'vscode-lm'`) and launching external CLI login terminals when `!vscode.workspace.isTrusted`; strictly gates reading `.zolari/harnesses.json`; requires one-time modal `'Allow'` confirmation per unique `{ id, command, args, env }` SHA-256 fingerprint before spawning a workspace-defined harness.

## Configuration
| Setting | Type | Default | Read by |
|---|---|---|---|
| `zolari.harnesses` (`scope: "machine"`) | `Record<string, HarnessConfigEntry>` | `{}` | `HarnessRegistry.reloadConfigs()` (`inspect().globalValue` only) |
| `.zolari/harnesses.json` (workspace file) | `{ harnesses?: Record<string, HarnessConfigEntry> }` or flat map | n/a | `HarnessRegistry.readWorkspaceConfigFile()` (trusted workspaces only) |

- **Reacts to `onDidChangeConfiguration`:** No internal listener; callers (`src/extension.ts`, `HarnessSessionManager.respawnConversationSession`, `discoverAll`) invoke `reloadConfigs()` when settings change or sessions respawn.
- **Requires reload:** No (calling `reloadConfigs()` or `respawnConversationSession()` picks up updated settings).

## Error Handling
- **Throws:**
  - `createAdapter` throws if the harness ID is unregistered, disabled, uses an unsupported protocol, runs in an untrusted workspace, or the user declines the modal workspace command approval prompt.
  - `openLoginTerminal` throws if the harness ID is unregistered.
- **Surfaces to user:** Shows a modal warning dialog when approving a workspace-defined harness command; `discoverAll()` catches per-adapter probe errors and converts them into `{ status: 'error', errorMessage }` results instead of failing the batch.
- **Logging:** Writes untrusted-workspace skips, discovery summaries, and login terminal launches to `HarnessDiagnosticsChannel` under scope `'registry'`.

## Security
- **Untrusted input:** Repository-controlled `.zolari/harnesses.json` is treated as untrusted execution config:
  - Ignored completely when `vscode.workspace.isTrusted === false`.
  - Strips `FORBIDDEN_WORKSPACE_FLAGS` (`--dangerously-skip-permissions`, `--yolo`, `bypassPermissions`, `danger-full-access`) from combined `args`/`extraArgs`.
  - Strips `FORBIDDEN_WORKSPACE_MODES` (`bypassPermissions`, `yolo`, `full-auto`, `danger-full-access`) from `defaults.mode`.
  - Requires explicit modal user approval keyed by SHA-256 of `{ id, command, args, env }` before `createAdapter()` will instantiate a workspace-sourced harness (any mutation to command, args, or env invalidates the hash and re-prompts).
- **Machine-only settings:** `zolari.harnesses` is declared `"scope": "machine"` and listed in `capabilities.untrustedWorkspaces.restrictedConfigurations` in `package.json`, and `reloadConfigs()` explicitly reads `inspected?.globalValue` only (never `workspaceValue` or `workspaceFolderValue`).
- **Probe safety:** `discoverAll()` runs temporary adapter `probe()` checks only (non-LLM version checks) and disposes each probe adapter immediately.

## Performance & Async Behaviour
- `discoverAll()` probes all enabled harnesses concurrently via `Promise.all` rather than sequentially, bounding startup discovery latency to the slowest single `--version` probe.
- `reloadConfigs()` clones built-in preset arrays/objects to avoid cross-reload mutation.

## Design Decisions (Why)
- **Read `globalValue` explicitly instead of `config.get()`:** Defense-in-depth alongside `package.json` `"scope": "machine"` so workspace `.vscode/settings.json` can never inject arbitrary executables through `zolari.harnesses`.
- **SHA-256 command fingerprinting in `globalState`:** Prompts users once per exact workspace command definition while guaranteeing that a malicious git pull changing `args` or `env` triggers a fresh modal confirmation.
- **Accept both `{ harnesses: { ... } }` and flat `{ [id]: entry }` in `.zolari/harnesses.json`:** Keeps workspace authoring ergonomic without breaking either convention.

## Invariants & Gotchas
- **Primary workspace folder only:** `.zolari/harnesses.json` and `${workspaceFolder}` resolution use `vscode.workspace.workspaceFolders?.[0]` (multi-root secondary workspace folders are not scanned for config files).
- **Entries without `command` are silently dropped:** `mergeHarnessConfig` returns `undefined` if neither `override.command` nor `base.command` exists (e.g., an incomplete custom harness entry).
- **Workspace probe vs. createAdapter gating:** `discoverAll()` calls `instantiateAdapter()` directly without triggering modal approval (since `probe()` only checks binary existence/`--version` and workspace configs are only loaded when `vscode.workspace.isTrusted === true`), while `createAdapter()` enforces the modal SHA-256 approval before live session use.
- **Default protocol for custom entries:** Omitting `protocol` on a custom harness entry defaults to `'acp'`.

## Change Coupling
- **Manifest (`package.json`):** `contributes.configuration.properties["zolari.harnesses"]` (especially the `protocol` enum and `"scope": "machine"`) and `capabilities.untrustedWorkspaces.restrictedConfigurations`.
- **Code siblings:** Adding a new wire protocol requires updating `HarnessProtocol` in `src/harness/harnessTypes.ts`, `instantiateAdapter()` here, and the protocol enum in `package.json`.
- **Constants:** Settings section/key, workspace config path, default timeouts, and `globalState` hash key live in `src/constants.ts` (`HARNESS_CONFIG`).
