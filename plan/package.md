# `package.json` Contributions

## Purpose
Define VS Code activation events, Workspace Trust capabilities, settings, commands, and menu entries for Zolari features (Chunk Selector, Plugin Launcher, Side Panel, and Universal Agent Harness Runtime).

## Package Metadata
- **`name`**: `zolari`
- **`displayName`**: `Zolari`

## `activationEvents`
- **`onStartupFinished`** — activates the extension after VS Code startup finishes so the bottom status bar launcher (`Zolari`) appears immediately and local agent harness auto-discovery runs in the background without slowing down startup.

## `capabilities`
- **`untrustedWorkspaces`**:
  - `supported: "limited"`
  - `restrictedConfigurations: ["zolari.harnesses"]`
  - Disables custom harness overrides and workspace `.zolari/harnesses.json` loading when a workspace is untrusted.

## Contributions

### `contributes.configuration`
- **`zolari.harnesses`** (`type: "object"`, `scope: "machine"`, `default: {}`) — per-harness overrides and custom ACP agent definitions (`enabled`, `displayName`, `protocol`, `command`, `args`, `extraArgs`, `env`, `cwd`, `connectTimeoutMs`, `idleTimeoutMs`, `defaults`). Scoped to `machine` so untrusted workspace settings cannot execute arbitrary commands.

### `contributes.commands`
- **`Zolari.helloWorld`**
  - **Title**: `Hello World`
- **`Zolari.addSelectionToChat`**
  - **Title**: `Add Selection to Chat`
  - **Category**: `Zolari`
- **`Zolari.addSelectionToBookmarks`**
  - **Title**: `Add Selection to Bookmarks`
  - **Category**: `Zolari`
- **`Zolari.openWindow`**
  - **Title**: `Toggle Zolari`
  - **Category**: `Zolari`
  - **Icon**: `{ "light": "resources/icon.svg", "dark": "resources/icon.svg" }` (uses `resources/icon.svg` for the editor title bar logo)
- **`zolari.harness.login`**
  - **Title**: `Sign In to Agent Harness`
  - **Category**: `Zolari`
- **`zolari.harness.restart`**
  - **Title**: `Restart Active Agent Harness`
  - **Category**: `Zolari`

### `contributes.submenus`
- **`Zolari.selectionMenu`**
  - **Label**: `Zolari`

### `contributes.menus`
- **`editor/context`**
  - **Submenu**: `Zolari.selectionMenu`
  - **When**: `editorHasSelection` (only shown when the user has selected text/lines in the active editor)
  - **Group**: `Zolari@1`
- **`Zolari.selectionMenu`**
  - `Zolari.addSelectionToChat` (`group: "1_selection@1"`)
  - `Zolari.addSelectionToBookmarks` (`group: "1_selection@2"`)
- **`editor/title`**
  - **Command**: `Zolari.openWindow`
  - **Group**: `navigation@1` (displays the Zolari logo inline in the top-right editor title bar whenever an editor is open; clicking it triggers `Zolari.openWindow`)

### `contributes.viewsContainers`
- **`secondarySidebar`**
  - **ID**: `zolari-side-panel` (must match VS Code's `/^[a-z0-9_-]+$/i` container ID rule — dots are rejected)
  - **Title**: `Zolari`
  - **Icon**: `resources/icon.svg`
  - Docks the Zolari tab directly in VS Code's right-hand Secondary Side Bar alongside built-in tabs such as `Chat`.

### `contributes.views`
- **`zolari-side-panel`**
  - **Type**: `webview`
  - **ID**: `Zolari.sidePanelView`
  - **Name**: `Zolari`
  - Automatically exposes VS Code's `Zolari.sidePanelView.focus` command used by `Zolari.openWindow` to reveal and focus the side panel.

## Dependencies & Scripts
- **`devDependencies`**: includes `@agentclientprotocol/sdk` (used strictly with `import type` so zero runtime bundle bloat is added to `dist/extension.js`).
- **`check-types`**: runs `tsc --noEmit && tsc -p tsconfig.webview.json --noEmit` to type-check both the Node extension host and browser-targeted webview `client.ts` files.
