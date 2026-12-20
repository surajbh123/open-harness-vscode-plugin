---
source: package.json
runtime: manifest
layer: build
domain: core
tier: full
status: active
stability: public-api
summary: Extension manifest defining activation events, Workspace Trust boundaries, settings, commands, menus, Secondary Side Bar views, and npm scripts.
keywords: [manifest, contributions, commands, menus, views, workspace-trust, settings, scripts]
manifest_refs:
  - contributes.configuration: zolari.logging.enabled, zolari.harnesses
  - contributes.commands: Zolari.helloWorld, Zolari.addSelectionToChat, Zolari.addSelectionToBookmarks, Zolari.addResourceToChat, Zolari.openWindow, Zolari.newConversation, Zolari.searchConversations, Zolari.renameConversation, zolari.harness.login, zolari.harness.restart, zolari.logging.openLogsFolder
  - contributes.keybindings: Zolari.searchConversations (Ctrl+Alt+F / Cmd+Alt+F), Zolari.renameConversation (F2 when !zolari.historyViewVisible)
  - contributes.submenus: Zolari.selectionMenu
  - contributes.viewsContainers: secondarySidebar:zolari-side-panel
  - contributes.views: Zolari.sidePanelView, Zolari.dropZoneView
activation_events:
  - onStartupFinished
# --- Auto-managed by docs:sync (do not edit manually) ---
exports: []
depends_on: []
used_by_count: 0
used_by: []
doc_hash: e1d0e4eb9ff4
---

# `package.json`

## Purpose
Declares the **Zolari** (`zolari`) VS Code extension manifest: activation lifecycle, Workspace Trust restrictions, configuration schema, commands, context/title menus, Secondary Side Bar webview view container, and build/verification npm scripts.
- **Out of scope:** Runtime command registration (`src/extension.ts`, `src/chunkSelector/index.ts`, `src/ui/launcher/index.ts`) and build bundling logic (`esbuild.js`).

## Contributions & Runtime Contract

### Activation & Capabilities
- **`activationEvents`**: `["onStartupFinished"]` — activates after VS Code startup completes so the bottom status bar launcher (`Zolari`) appears immediately and background harness CLI discovery runs without delaying IDE startup.
- **`capabilities.untrustedWorkspaces`**:
  - `supported: "limited"`
  - `restrictedConfigurations: ["zolari.harnesses"]`
  - Disables custom harness overrides and workspace `.zolari/harnesses.json` execution in untrusted workspaces.

### Commands, Menus & Views
- **Commands (`contributes.commands`):**
  - `Zolari.helloWorld` (`Hello World`)
  - `Zolari.addSelectionToChat` (`Zolari: Add Selection to Chat`)
  - `Zolari.addSelectionToBookmarks` (`Zolari: Add Selection to Bookmarks`)
  - `Zolari.addResourceToChat` (`Zolari: Add to Chat`)
  - `Zolari.openWindow` (`Zolari: Toggle Zolari`, icon `resources/icon.svg`)
  - `Zolari.newConversation` (`Zolari: New Conversation`)
  - `Zolari.searchConversations` (`Zolari: Search Conversations`)
  - `Zolari.renameConversation` (`Zolari: Rename Conversation`)
  - `zolari.harness.login` (`Zolari: Sign In to Agent Harness`)
  - `zolari.harness.restart` (`Zolari: Restart Active Agent Harness`)
  - `zolari.logging.openLogsFolder` (`Zolari: Open Logs Folder`)
- **Keybindings (`contributes.keybindings`):**
  - `Zolari.searchConversations`: `ctrl+alt+f` / `cmd+alt+f` when `focusedView == 'Zolari.sidePanelView'`.
  - `Zolari.renameConversation`: `f2` when `focusedView == 'Zolari.sidePanelView' && !zolari.historyViewVisible` (preserving native `F2` inline row rename inside History).
- **Submenus & Menus (`contributes.submenus`, `contributes.menus`):**
  - `editor/context` -> `Zolari.selectionMenu` (`when: "editorHasSelection"`, `group: "Zolari@1"`), exposing `Zolari.addSelectionToChat` (`1_selection@1`) and `Zolari.addSelectionToBookmarks` (`1_selection@2`).
  - `editor/title` -> `Zolari.openWindow` (`group: "navigation@1"`), rendering the top-right Zolari SVG logo when an editor is open.
  - `explorer/context` and `editor/title/context` -> `Zolari.addResourceToChat` (`group: "Zolari@1"`), allowing 1-click attachment of Explorer files, folders, images, or open editor tabs to Chat.
- **Views (`contributes.viewsContainers`, `contributes.views`):**
  - `secondarySidebar` container `zolari-side-panel` (`Zolari`, `resources/icon.svg`) containing webview `Zolari.sidePanelView` (implicitly exposes VS Code's `Zolari.sidePanelView.focus` command) and native tree view `Zolari.dropZoneView` (`Drop to Attach`, supporting no-`Shift` drag-and-drop).

### Scripts & Dependencies
- `compile`: `npm run check-types && npm run lint && node esbuild.js`
- `package` / `vscode:prepublish`: `npm run check-types && npm run lint && node esbuild.js --production`
- `check-types`: `tsc --noEmit && tsc -p tsconfig.webview.json --noEmit` (type-checks both Node extension host and browser webview client code)
- `lint`: `eslint src`
- `docs:sync` / `docs:check`: runs `node scripts/sync-plan-docs.mjs` (and `--check` for staleness verification)
- `test` / `test:integration` / `test:integration:bookmarks`: runs `vscode-test` across all compiled suites or filters to `"PromptInput Harness Integration"` / `"Bookmarks Context Workflow Integration"` via `--grep`
- `devDependencies`: includes `@agentclientprotocol/sdk` (used strictly with `import type` so zero runtime bundle bloat is added to `dist/extension.js`) and `mermaid` (prebuilt `dist/mermaid.min.js` is copied by `esbuild.js` to `dist/webview/mermaid/mermaid.min.js` for lazy webview diagram rendering).

## Configuration
| Setting | Type | Default | Read by |
|---|---|---|---|
| `zolari.logging.enabled` | `boolean` | `false` | `src/utils/logger/logger.ts` |
| `zolari.harnesses` | `object` (`scope: "machine"`) | `{}` | `src/harness/harnessRegistry.ts` |

- `zolari.logging.enabled`: Enables structured Zolari diagnostic logging (`Zolari` Output Channel and workspace-scoped timestamped session log files under `<storageUri>/logs/` with automatic 3 MiB rotation) in production builds (always enabled in development builds); reacts live to `onDidChangeConfiguration` without requiring a reload.
- `zolari.harnesses`: Supports per-harness keys: `enabled`, `displayName`, `protocol` (`acp | codex-app-server | claude-stream-json | agy-stream-json | cursor-stream-json | goose-stream-json | vscode-lm`), `command`, `args`, `extraArgs`, `env`, `cwd`, `connectTimeoutMs` (min `1000`), `idleTimeoutMs` (min `10000`), `defaults` (`model`, `mode`, `effort`).
- **Reacts to `onDidChangeConfiguration`:** yes (`zolari.logging.enabled` handled live in `src/utils/logger/logger.ts`; `zolari.harnesses` reloaded via `src/harness/harnessRegistry.ts`)
- **Requires reload:** no

## Security
- **`scope: "machine"` + `restrictedConfigurations: ["zolari.harnesses"]`:** Prevents untrusted workspace settings from injecting arbitrary CLI binaries/arguments into harness child processes.

## Invariants & Gotchas
- **View container ID syntax:** `zolari-side-panel` must match VS Code's `/^[a-z0-9_-]+$/i` rule — dots are rejected by VS Code.
- **Static literal mirroring:** VS Code requires literal strings in `package.json`; every command ID, view ID, and setting key must remain byte-for-byte identical to `src/constants.ts`.
- **Entry point:** `main` is `./dist/extension.js` (emitted by `esbuild.js`).

## Change Coupling
- **Code siblings:** Command IDs, view IDs, and setting keys must match `src/constants.ts` (`COMMANDS`, `SIDE_PANEL`, `LOGGING_CONFIG`, `HARNESS_CONFIG`).
- **Build & docs:** Updating `scripts` or `devDependencies` affects `esbuild.js`, `scripts/sync-plan-docs.mjs`, and `plan/README.md`.
