---
source: src/ui/sidePanel/components/promptInput/index.ts
runtime: extension-host
layer: webview-host
domain: side-panel
tier: minimal
status: active
stability: public-api
summary: Public barrel re-exporting promptInput config, IPC message types, icons, HTML markup, styles, and webview script loader.
keywords: [prompt-input, barrel, exports, side-panel]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - AgentQuestionViewModel
  - ContextDisplayMode
  - DEFAULT_PROMPT_INPUT_CONFIG
  - ExtensionToWebviewMessage
  - HarnessAuthMethodView
  - HarnessCapabilitiesView
  - HarnessConnectionState
  - HarnessOptionChoiceView
  - HarnessStateSnapshot
  - HarnessSummaryView
  - PromptHeaderHint
  - PromptInputConfig
  - PromptOptionItem
  - PromptOptionVariant
  - ToolApprovalViewModel
  - ToolCallViewModel
  - TurnUsageSnapshot
  - WebviewToExtensionMessage
  - PROMPT_INPUT_ICONS
  - getPromptInputIconSvg
  - getPromptInputMarkup
  - getPromptInputScript
  - getPromptInputStyles
depends_on:
  - src/ui/sidePanel/components/promptInput/config.ts
  - src/ui/sidePanel/components/promptInput/icons.ts
  - src/ui/sidePanel/components/promptInput/markup.ts
  - src/ui/sidePanel/components/promptInput/script.ts
  - src/ui/sidePanel/components/promptInput/styles.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 5bb64df32edf
---

# `src/ui/sidePanel/components/promptInput/index.ts`

## Purpose
Public barrel module for the `promptInput` side-panel component, re-exporting declarative configuration types and defaults, harness IPC view models, icons, HTML markup builder, CSS link loader, and webview script loader.
- **Out of scope:** Implementation of each sub-module (`config.ts`, `icons.ts`, `markup.ts`, `script.ts`, `styles.ts`) and browser-bundled client scripts (`client.ts`, `client/*`).

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/components/promptInput/config.ts`: `AgentQuestionViewModel`, `ContextDisplayMode`, `DEFAULT_PROMPT_INPUT_CONFIG`, `ExtensionToWebviewMessage`, `HarnessAuthMethodView`, `HarnessCapabilitiesView`, `HarnessConnectionState`, `HarnessOptionChoiceView`, `HarnessStateSnapshot`, `HarnessSummaryView`, `PromptHeaderHint`, `PromptInputConfig`, `PromptOptionItem`, `PromptOptionVariant`, `ToolApprovalViewModel`, `ToolCallViewModel`, `TurnUsageSnapshot`, `WebviewToExtensionMessage`
- From `src/ui/sidePanel/components/promptInput/icons.ts`: `PROMPT_INPUT_ICONS`, `getPromptInputIconSvg`
- From `src/ui/sidePanel/components/promptInput/markup.ts`: `getPromptInputMarkup`
- From `src/ui/sidePanel/components/promptInput/script.ts`: `getPromptInputScript`
- From `src/ui/sidePanel/components/promptInput/styles.ts`: `getPromptInputStyles`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/promptInput/config.ts` — `AgentQuestionViewModel`, `ContextDisplayMode`, `DEFAULT_PROMPT_INPUT_CONFIG`, `ExtensionToWebviewMessage`, `HarnessAuthMethodView`, `HarnessCapabilitiesView`, `HarnessConnectionState`, `HarnessOptionChoiceView` *(+10 more)*
  - `src/ui/sidePanel/components/promptInput/icons.ts` — `getPromptInputIconSvg`, `PROMPT_INPUT_ICONS`
  - `src/ui/sidePanel/components/promptInput/markup.ts` — `getPromptInputMarkup`
  - `src/ui/sidePanel/components/promptInput/script.ts` — `getPromptInputScript`
  - `src/ui/sidePanel/components/promptInput/styles.ts` — `getPromptInputStyles`
<!-- AUTO:DEPS:END -->

## Change Coupling
- **Code siblings:** Re-exports host-side builders (`markup.ts`, `script.ts`, `styles.ts`) alongside shared config/icons; webview code must import `./config` or `./icons` directly rather than this barrel so `vscode` is never pulled into browser bundles.
