# Project Features

This document outlines the planned and implemented features for the VS Code plugin.

## Overview
- **Project**: VS Code Plugin (`ai-plugin`)
- **Status**: In development (Chunk Selector + Plugin Launcher + Side Panel + Dev Logger implemented)

## Core Features
- **Chunk Selector — Store Selected Lines (Editor Context Menu)**: Right-click selected lines in any editor to save them into an array for later use in HarnessKit.
  - [package.json contributions](./package.md)
  - [src/extension.ts](./src/extension.md)
  - [src/chunkSelector/index.ts](./src/chunkSelector/index.md)
  - [src/chunkSelector/storeSelectedLines.ts](./src/chunkSelector/storeSelectedLines.md)
  - [src/stateStore/lineStore.ts](./src/stateStore/lineStore.md)
- **Plugin Launcher — Editor Title Logo & Status Bar Link**: Show the HarnessKit SVG logo (`resources/icon.svg`) in the top-right editor title bar (`editor/title`) and the `HarnessKit` name in the bottom-right status bar (next to `Ln/Col`), both triggering `HarnessKit.openWindow` to open the HarnessKit Secondary Side Bar.
  - [package.json contributions](./package.md)
  - [src/extension.ts](./src/extension.md)
  - [src/ui/launcher/index.ts](./src/ui/launcher/index.md)
  - [src/ui/launcher/statusBar.ts](./src/ui/launcher/statusBar.md)
- **Side Panel (Secondary Side Bar)**: Dedicated HarnessKit webview tab docked inside VS Code's right-hand Secondary Side Bar, opened and focused when clicking either launcher trigger (`HarnessKit.openWindow`).
  - [package.json contributions](./package.md)
  - [src/extension.ts](./src/extension.md)
  - [src/ui/sidePanel/index.ts](./src/ui/sidePanel/index.md)
  - [src/ui/sidePanel/sidePanelProvider.ts](./src/ui/sidePanel/sidePanelProvider.md)
- **Development Logger (Stripped in Production)**: Structured dev-only logger for tracing execution and errors, automatically removed in final production builds via `esbuild`.
  - [src/utils/logger/logger.ts](./src/utils/logger/logger.md)
  - [esbuild.js](./esbuild.md)

## Planned / Future Features
- _TBD — list upcoming or nice-to-have features here._
