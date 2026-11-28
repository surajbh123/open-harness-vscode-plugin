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
  - **Title**: `Open HarnessKit`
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
