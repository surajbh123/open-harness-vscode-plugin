# `package.json` Contributions

## Purpose
Define VS Code activation events, commands, and menu entries for HarnessKit features (Chunk Selector and Plugin Launcher).

## `activationEvents`
- **`onStartupFinished`** — activates the extension after VS Code startup finishes so the bottom status bar launcher (`HarnessKit`) appears immediately without slowing down startup.

## Contributions

### `contributes.commands`
- **`HarnessKit.helloWorld`**
  - **Title**: `Hello World`
- **`HarnessKit.storeSelectedLines`**
  - **Title**: `Store Selected Lines`
  - **Category**: `HarnessKit`
- **`HarnessKit.openWindow`**
  - **Title**: `Toggle HarnessKit`
  - **Category**: `HarnessKit`
  - **Icon**: `{ "light": "resources/icon.svg", "dark": "resources/icon.svg" }` (uses `resources/icon.svg` for the editor title bar logo)

### `contributes.menus`
- **`editor/context`**
  - **Command**: `HarnessKit.storeSelectedLines`
  - **When**: `editorHasSelection` (only shown when the user has selected text/lines in the active editor)
  - **Group**: `HarnessKit@1`
- **`editor/title`**
  - **Command**: `HarnessKit.openWindow`
  - **Group**: `navigation@1` (displays the HarnessKit logo inline in the top-right editor title bar whenever an editor is open; clicking it triggers `HarnessKit.openWindow`)

### `contributes.viewsContainers`
- **`secondarySidebar`**
  - **ID**: `harnesskit-side-panel` (must match VS Code's `/^[a-z0-9_-]+$/i` container ID rule — dots are rejected)
  - **Title**: `HarnessKit`
  - **Icon**: `resources/icon.svg`
  - Docks the HarnessKit tab directly in VS Code's right-hand Secondary Side Bar alongside built-in tabs such as `Chat`.

### `contributes.views`
- **`harnesskit-side-panel`**
  - **Type**: `webview`
  - **ID**: `HarnessKit.sidePanelView`
  - **Name**: `HarnessKit`
  - Automatically exposes VS Code's `HarnessKit.sidePanelView.focus` command used by `HarnessKit.openWindow` to reveal and focus the side panel.

## Scripts
- `check-types`: runs `tsc --noEmit && tsc -p tsconfig.webview.json --noEmit` to type-check both the Node extension host and browser-targeted webview `client.ts` files.
