# Project Features

This document outlines the planned features for the VS Code plugin.

## Overview
- **Project**: VS Code Plugin (`ai-plugin`)
- **Status**: In development (Chunk Selector + Dev Logger implemented)

## Core Features
- **Chunk Selector — Store Selected Lines (Editor Context Menu)**: Right-click selected lines in any editor to save them into an array for later use in HarnessKit.
  - [package.json contributions](./package.md)
  - [src/extension.ts](./src/extension.md)
  - [src/chunkSelector/index.ts](./src/chunkSelector/index.md)
  - [src/chunkSelector/storeSelectedLines.ts](./src/chunkSelector/storeSelectedLines.md)
  - [src/stateStore/lineStore.ts](./src/stateStore/lineStore.md)
- **Development Logger (Stripped in Production)**: Structured dev-only logger for tracing execution and errors, automatically removed in final production builds via `esbuild`.
  - [src/utils/logger/logger.ts](./src/utils/logger/logger.md)
  - [esbuild.js](./esbuild.md)

## Planned / Future Features
- _TBD — list upcoming or nice-to-have features here._
