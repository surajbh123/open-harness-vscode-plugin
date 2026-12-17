# Project Features

This document outlines the planned and implemented features for the VS Code plugin.

## Overview
- **Project**: VS Code Plugin (`ai-plugin`)
- **Status**: In development (Chunk Selector + Plugin Launcher + Side Panel (Top Bar, Chat & Bookmarks) & Prompt Input Composer + Line, Bookmark & Message Stores + Dev Logger implemented)

## Core Features
- **Chunk Selector — Zolari Selection Submenu (Editor Context Menu)**: Right-click selected lines in any editor and open the **Zolari** submenu to choose **Add Selection to Chat** (attaches the selection as a code chip in the Zolari Chat composer via `LineStore`) or **Add Selection to Bookmarks** (saves the selection into `BookmarkStore` and syncs the Zolari Bookmarks view).
  - [package.json contributions](./package.md)
  - [src/extension.ts](./src/extension.md)
  - [src/chunkSelector/index.ts](./src/chunkSelector/index.md)
  - [src/chunkSelector/storeSelectedLines.ts](./src/chunkSelector/storeSelectedLines.md)
  - [src/stateStore/lineStore.ts](./src/stateStore/lineStore.md)
  - [src/stateStore/bookmarkTypes.ts](./src/stateStore/bookmarkTypes.md)
  - [src/stateStore/bookmarkStore.ts](./src/stateStore/bookmarkStore.md)
- **Plugin Launcher — Editor Title Logo & Status Bar Link**: Show the Zolari SVG logo (`resources/icon.svg`) in the top-right editor title bar (`editor/title`) and the `Zolari` name in the bottom-right status bar (next to `Ln/Col`), both triggering `Zolari.openWindow` to toggle the Zolari Secondary Side Bar.
  - [package.json contributions](./package.md)
  - [src/extension.ts](./src/extension.md)
  - [src/ui/launcher/index.ts](./src/ui/launcher/index.md)
  - [src/ui/launcher/statusBar.ts](./src/ui/launcher/statusBar.md)
- **Side Panel (Secondary Side Bar), Top Bar, Chat & Bookmarks Views, and Prompt Input Composer**: Dedicated Zolari webview tab docked inside VS Code's right-hand Secondary Side Bar with a config-driven customizable top bar (`Zolari` title + injected `+`, divider, `Chat`, `History`, `Bookmarks`, `Cloud`, and `More` actions), a **Chat** view with pending attached selection chips and a config-driven bottom prompt composer (`+ Add`, `Agent`, `Local`, `Default`, multi-line text area, `Efficiency`, settings, `mic`, and circular arrow-up SVG Send button), and a **Bookmarks** workspace: single-click opens a minimal half-height **Split Mode** (view-by-category only), while double-click opens the independent **Full Bookmarks Window** with custom categories & Active Category routing, soft-delete Move to Trash & Restore, Live Search, Category Filter, `Group by: File / (None)`, `#tags`, multi-select batch send, and a bottom inline **Code Preview Pane** (line numbers, syntax highlighting, Word Wrap, Copy, editable Notes, `Open in Editor`, and `Send Selected to Chat`). Submitted text (along with any attached selections) is printed in the panel's output area and collected in a session-scoped `MessageStore`.
  - [package.json contributions](./package.md)
  - [src/extension.ts](./src/extension.md)
  - [src/ui/sidePanel/index.ts](./src/ui/sidePanel/index.md)
  - [src/ui/sidePanel/sidePanelProvider.ts](./src/ui/sidePanel/sidePanelProvider.md)
  - [src/ui/sidePanel/bookmarksMessageHandler.ts](./src/ui/sidePanel/bookmarksMessageHandler.md)
  - [src/ui/sidePanel/components/topBar/index.ts](./src/ui/sidePanel/components/topBar/index.md)
  - [src/ui/sidePanel/components/topBar/config.ts](./src/ui/sidePanel/components/topBar/config.md)
  - [src/ui/sidePanel/components/topBar/icons.ts](./src/ui/sidePanel/components/topBar/icons.md)
  - [src/ui/sidePanel/components/topBar/styles.ts & styles.css](./src/ui/sidePanel/components/topBar/styles.md)
  - [src/ui/sidePanel/components/topBar/markup.ts](./src/ui/sidePanel/components/topBar/markup.md)
  - [src/ui/sidePanel/components/topBar/script.ts](./src/ui/sidePanel/components/topBar/script.md)
  - [src/ui/sidePanel/components/topBar/client.ts](./src/ui/sidePanel/components/topBar/client.md)
  - [src/ui/sidePanel/components/promptInput/index.ts](./src/ui/sidePanel/components/promptInput/index.md)
  - [src/ui/sidePanel/components/promptInput/config.ts](./src/ui/sidePanel/components/promptInput/config.md)
  - [src/ui/sidePanel/components/promptInput/icons.ts](./src/ui/sidePanel/components/promptInput/icons.md)
  - [src/ui/sidePanel/components/promptInput/styles.ts & styles.css](./src/ui/sidePanel/components/promptInput/styles.md)
  - [src/ui/sidePanel/components/promptInput/markup.ts](./src/ui/sidePanel/components/promptInput/markup.md)
  - [src/ui/sidePanel/components/promptInput/script.ts](./src/ui/sidePanel/components/promptInput/script.md)
  - [src/ui/sidePanel/components/promptInput/client.ts](./src/ui/sidePanel/components/promptInput/client.md)
  - [src/ui/sidePanel/components/bookmarks/index.ts](./src/ui/sidePanel/components/bookmarks/index.md)
  - [src/ui/sidePanel/components/bookmarks/config.ts](./src/ui/sidePanel/components/bookmarks/config.md)
  - [src/ui/sidePanel/components/bookmarks/icons.ts](./src/ui/sidePanel/components/bookmarks/icons.md)
  - [src/ui/sidePanel/components/bookmarks/styles.ts & styles.css](./src/ui/sidePanel/components/bookmarks/styles.md)
  - [src/ui/sidePanel/components/bookmarks/markup.ts](./src/ui/sidePanel/components/bookmarks/markup.md)
  - [src/ui/sidePanel/components/bookmarks/script.ts](./src/ui/sidePanel/components/bookmarks/script.md)
  - [src/ui/sidePanel/components/bookmarks/client.ts](./src/ui/sidePanel/components/bookmarks/client.md)
  - [src/ui/sidePanel/components/bookmarks/client/state.ts](./src/ui/sidePanel/components/bookmarks/client/state.md)
  - [src/ui/sidePanel/components/bookmarks/client/formatters.ts](./src/ui/sidePanel/components/bookmarks/client/formatters.md)
  - [src/ui/sidePanel/components/bookmarks/client/toolbarController.ts](./src/ui/sidePanel/components/bookmarks/client/toolbarController.md)
  - [src/ui/sidePanel/components/bookmarks/client/listRenderer.ts](./src/ui/sidePanel/components/bookmarks/client/listRenderer.md)
  - [src/ui/sidePanel/components/bookmarks/client/previewPane.ts](./src/ui/sidePanel/components/bookmarks/client/previewPane.md)
  - [src/stateStore/bookmarkTypes.ts](./src/stateStore/bookmarkTypes.md)
  - [src/stateStore/bookmarkStore.ts](./src/stateStore/bookmarkStore.md)
  - [src/stateStore/messageStore.ts](./src/stateStore/messageStore.md)
  - [tsconfig.webview.json](./tsconfig.webview.md)
- **Central Application Constants**: Single source of truth for extension branding (`APP_NAME`), command IDs, selection targets & labels (`chat`, `bookmarks`), status bar config, side panel IDs, top bar IDs/labels, UI copy, and logger scopes shared across both extension host and webview scripts.
  - [src/constants.ts](./src/constants.md)
- **Development Logger (Stripped in Production)**: Structured dev-only logger for tracing execution and errors, automatically removed in final production builds via `esbuild`.
  - [src/utils/logger/logger.ts](./src/utils/logger/logger.md)
  - [esbuild.js](./esbuild.md)

## Planned / Future Features
- _TBD — list upcoming or nice-to-have features here._
