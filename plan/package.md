# `package.json` Contributions

## Purpose
Define the VS Code command and right-click editor context menu entry for storing selected lines.

## Planned Contributions

### `contributes.commands`
- **`JarvisChat.storeSelectedLines`**
  - **Title**: `Store Selected Lines`
  - **Category**: `JarvisChat`

### `contributes.menus`
- **`editor/context`**
  - **Command**: `JarvisChat.storeSelectedLines`
  - **When**: `editorHasSelection` (only shown when the user has selected text/lines in the active editor)
  - **Group**: `JarvisChat@1`
