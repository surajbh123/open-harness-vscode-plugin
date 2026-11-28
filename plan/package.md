# `package.json` Contributions

## Purpose
Define the VS Code command and right-click editor context menu entry for storing selected lines.

## Contributions

### `contributes.commands`
- **`HarnessKit.helloWorld`**
  - **Title**: `Hello World`
- **`HarnessKit.storeSelectedLines`**
  - **Title**: `Store Selected Lines`
  - **Category**: `HarnessKit`

### `contributes.menus`
- **`editor/context`**
  - **Command**: `HarnessKit.storeSelectedLines`
  - **When**: `editorHasSelection` (only shown when the user has selected text/lines in the active editor)
  - **Group**: `HarnessKit@1`
