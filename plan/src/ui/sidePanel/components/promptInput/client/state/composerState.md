---
source: src/ui/sidePanel/components/promptInput/client/state/composerState.ts
runtime: webview
layer: state
domain: side-panel
tier: standard
status: active
stability: public-api
summary: Defines the shared mutable webview ComposerState, VsCodeWebviewApi, mention/picker state types, and baseline state factories.
keywords: [composer-state, webview-state, tracked-mention, mention-picker-state, harness-client-state, vscode-webview-api]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - VsCodeWebviewApi
  - TrackedMention
  - MentionPickerState
  - HarnessClientState
  - createInitialHarnessClientState
  - ActiveThreadDraft
  - ComposerState
  - createComposerState
depends_on: []
type_depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/stateStore/messageTypes.ts
  - src/ui/sidePanel/components/promptInput/config.ts
  - src/ui/sidePanel/components/shared/client/vscodeApi.ts
used_by_count: 23
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts
  - src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts
  - src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts
  - src/ui/sidePanel/components/promptInput/client.ts
  - src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts
  - src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts
  - src/ui/sidePanel/components/promptInput/client/contextTray/compactChipsRenderer.ts
doc_hash: ddae33f779f9
---

# `src/ui/sidePanel/components/promptInput/client/state/composerState.ts`

## Purpose
Defines the shared mutable webview state container (`ComposerState`), typed VS Code webview messaging handle (`VsCodeWebviewApi`), mention tracking and picker state interfaces, and factory initializers consumed across composer options, textarea, context tray, mention picker, slash picker, and message list controllers.
- **Out of scope:** Mutating state in response to user interaction or host messages (`client.ts` and sibling controller modules under `client/*`), and extension-host durable stores (`src/stateStore/*`).

## Public Contract & References
### Behaviour & Side Effects
- `createInitialHarnessClientState()`: Pure factory returning a baseline disconnected `HarnessClientState` with all `capabilities` flags set to `false` and empty arrays for `availableHarnesses`, `models`, `modes`, `effortLevels`, and `slashCommands`.
- `createComposerState(config, icons)`: Pure factory initializing `ComposerState` with empty `optionValues`, empty `attachedContext`, `contextDisplayMode` defaulting to `'chips'`, empty `trackedMentions`, closed `picker` state, baseline disconnected `harness`, `openOptionDropdownId: null`, and `ephemeralBannerDismissed: false` (plus optional `workspaceStorage` banner state populated via `syncWorkspaceStorageState`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `VsCodeWebviewApi` | type | `src/ui/sidePanel/components/harnessOutput/client/blockRegistry.ts`, `src/ui/sidePanel/components/harnessOutput/client/fileLinkComponent.ts`, `src/ui/sidePanel/components/harnessOutput/client/markdownRenderer.ts`, `src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts`, `src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts`, `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts`, `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`, `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts`, *(+10 more)* |
| `TrackedMention` | interface | `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionParser.ts` |
| `MentionPickerState` | interface | _local / re-exported_ |
| `HarnessClientState` | type | _local / re-exported_ |
| `createInitialHarnessClientState` | `() -> HarnessClientState` | _entry point / internal_ |
| `ActiveThreadDraft` | interface | _local / re-exported_ |
| `ComposerState` | interface | `src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts`, `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`, `src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts`, `src/ui/sidePanel/components/promptInput/client/contextTray/compactChipsRenderer.ts`, `src/ui/sidePanel/components/promptInput/client/contextTray/index.ts`, `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerController.ts`, `src/ui/sidePanel/components/promptInput/client/mentionPicker/mentionPickerView.ts`, `src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts`, *(+5 more)* |
| `createComposerState` | `(config: PromptInputConfig, icons: Readonly<Record<string, string>>) -> ComposerState` | `src/ui/sidePanel/components/promptInput/client.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ContextReference`, `ContextSearchCandidate`, `ContextTrigger`
  - `src/stateStore/messageTypes.ts` — `PromptOptionValue`
  - `src/ui/sidePanel/components/promptInput/config.ts` — `ContextDisplayMode`, `HarnessStateSnapshot`, `PromptInputConfig`, `WebviewToExtensionMessage`, `WorkspaceStorageBannerState`
  - `src/ui/sidePanel/components/shared/client/vscodeApi.ts` — `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->

- **State & Storage:** Pure in-memory webview runtime state; cleared when the webview is hidden/destroyed and re-hydrated by the extension host after `{ type: 'ready' }`.

## Invariants & Gotchas
- **Runtime boundary:** Uses `import type` exclusively for shared types from `src/stateStore/*` and `../../config`; never import `vscode` or runtime extension-host code into this webview-bundled module.
- **Direct mutation contract:** Child controllers mutate fields on the shared `ComposerState` object in place (such as `attachedContext`, `harness`, `optionValues`, `trackedMentions`, `picker`, and `openOptionDropdownId`); no reactive observable wrapper exists, so callers must invoke the corresponding controller render/sync methods after mutations.
- **Default context display mode:** Falls back to `'chips'` whenever `config.contextDisplayMode` is omitted.

## Change Coupling
- **Code siblings:** Any field additions or renames on `HarnessStateSnapshot` / `HarnessCapabilitiesView` in `src/ui/sidePanel/components/promptInput/config.ts` must be reflected in `createInitialHarnessClientState()`.
- **Code siblings:** Changing `ComposerState`, `TrackedMention`, or `MentionPickerState` shapes requires checking all webview controllers under `src/ui/sidePanel/components/promptInput/client/*`.
