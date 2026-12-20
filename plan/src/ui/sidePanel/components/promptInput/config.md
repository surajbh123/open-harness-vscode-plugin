---
source: src/ui/sidePanel/components/promptInput/config.ts
runtime: shared
layer: shared-types
domain: side-panel
tier: standard
status: active
stability: public-api
summary: Defines promptInput composer configuration, default options, harness/turn view models, and typed webview-extension IPC message unions.
keywords: [prompt-input, ipc-messages, harness-state, config, view-models, shared-types]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - PromptOptionVariant
  - ContextDisplayMode
  - HarnessConnectionState
  - HarnessItemConnectionStatus
  - HarnessSummaryView
  - HarnessOptionChoiceView
  - HarnessAuthMethodView
  - HarnessCapabilitiesView
  - ToolCallViewModel
  - ToolApprovalViewModel
  - AgentQuestionViewModel
  - TurnUsageSnapshot
  - QueuedSwitchView
  - HarnessStateSnapshot
  - PromptOptionItem
  - PromptHeaderHint
  - PromptInputConfig
  - WebviewToExtensionMessage
  - WorkspaceStorageBannerState
  - ExtensionToWebviewMessage
  - DEFAULT_PROMPT_INPUT_CONFIG
depends_on:
  - src/constants.ts
type_depends_on:
  - src/stateStore/context/contextTypes.ts
  - src/stateStore/lineStore.ts
  - src/stateStore/messageTypes.ts
used_by_count: 21
used_by:
  - src/stateStore/conversationRuntimeRegistry.ts
  - src/ui/sidePanel/components/harnessOutput/client/commandGroupComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts
  - src/ui/sidePanel/components/promptInput/client.ts
  - src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts
  - src/ui/sidePanel/components/promptInput/client/composer/textareaController.ts
  - src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
  - src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts
  - src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts
doc_hash: 3998dce1219a
---

# `src/ui/sidePanel/components/promptInput/config.ts`

## Purpose
Defines the shared TypeScript contract between the extension host and the `promptInput` webview client: declarative composer options (`PromptInputConfig`, `DEFAULT_PROMPT_INPUT_CONFIG`), agent harness and streaming turn view models, and both directions of typed webview ↔ extension IPC messages.
- **Out of scope:** Host message dispatch (`src/ui/sidePanel/sidePanelProvider.ts`, `src/ui/sidePanel/context/contextMessageHandler.ts`, `src/ui/sidePanel/harnessMessageHandler.ts`), webview client rendering (`src/ui/sidePanel/components/promptInput/client.ts`), and canonical store entity definitions (`src/stateStore/*`).

## Public Contract & References
### Behaviour & Side Effects
- `DEFAULT_PROMPT_INPUT_CONFIG`: Provides initial composer defaults with `contextDisplayMode: 'chips'`, `headerHint` (`showStatusDot: true`), `topOptions` (`add` dashed button, `agent` harness dropdown, `default` execution mode dropdown), `footerLeftOptions` (`efficiency` model dropdown, `effort` reasoning effort dropdown, `settings` icon button), and `footerRightActions` (`image` attach image icon, `mic` voice input icon).
- **View Models:** Defines `HarnessConnectionState`, `HarnessItemConnectionStatus`, `HarnessSummaryView`, `HarnessOptionChoiceView`, `HarnessAuthMethodView`, `HarnessCapabilitiesView`, `HarnessStateSnapshot`, `WorkspaceStorageBannerState`, `ToolCallViewModel` (including optional `locations` with `displayPath`/`verified` and `inputPreview`/`outputPreview`), `ToolApprovalViewModel`, `AgentQuestionViewModel`, and `TurnUsageSnapshot`.
- **IPC Message Unions:** Defines `WebviewToExtensionMessage` (spanning ready/chat, options, selections/context search/attach/drop, external URL open, harness selection/test/refresh/login, turn cancel, tool approval/question resolution, diff preview, image paste/picker, large pasted text & dropped text file staging, arena compare, raw prompt/response `.txt` download & editor open with optional `contentKind: 'prompt' | 'response'`, rename requests, and `requestWorkspaceTrust`) and `ExtensionToWebviewMessage` (spanning messages/config/context sync, `syncWorkspaceStorageState`, harness state sync, streaming deltas, usage, plan/tool updates, and inline approval/question prompts).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `PromptOptionVariant` | type | _local / re-exported_ |
| `ContextDisplayMode` | type | `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` |
| `HarnessConnectionState` | type | `src/stateStore/conversationRuntimeRegistry.ts` |
| `HarnessItemConnectionStatus` | type | `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`, `src/ui/sidePanel/harnessMessageHandler.ts` |
| `HarnessSummaryView` | interface | `src/ui/sidePanel/harnessMessageHandler.ts` |
| `HarnessOptionChoiceView` | interface | _local / re-exported_ |
| `HarnessAuthMethodView` | interface | `src/ui/sidePanel/harnessMessageHandler.ts` |
| `HarnessCapabilitiesView` | interface | `src/ui/sidePanel/harnessMessageHandler.ts` |
| `ToolCallViewModel` | interface | `src/stateStore/conversationRuntimeRegistry.ts`, `src/ui/sidePanel/components/harnessOutput/client/commandGroupComponent.ts`, `src/ui/sidePanel/components/harnessOutput/client/readFilesGroupComponent.ts`, `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`, `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`, `src/ui/sidePanel/harnessMessageHandler.ts` |
| `ToolApprovalViewModel` | interface | `src/stateStore/conversationRuntimeRegistry.ts`, `src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts`, `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`, `src/ui/sidePanel/harnessMessageHandler.ts` |
| `AgentQuestionViewModel` | interface | `src/stateStore/conversationRuntimeRegistry.ts`, `src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts`, `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`, `src/ui/sidePanel/harnessMessageHandler.ts` |
| `TurnUsageSnapshot` | interface | `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`, `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` |
| `QueuedSwitchView` | interface | _local / re-exported_ |
| `HarnessStateSnapshot` | interface | `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`, `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts`, `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts`, `src/ui/sidePanel/components/promptInput/client/state/composerState.ts`, `src/ui/sidePanel/harnessMessageHandler.ts` |
| `PromptOptionItem` | interface | `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`, `src/ui/sidePanel/components/promptInput/markup.ts` |
| `PromptHeaderHint` | interface | _local / re-exported_ |
| `PromptInputConfig` | interface | `src/ui/sidePanel/components/promptInput/client.ts`, `src/ui/sidePanel/components/promptInput/client/composer/optionsController.ts`, `src/ui/sidePanel/components/promptInput/client/state/composerState.ts`, `src/ui/sidePanel/components/promptInput/markup.ts`, `src/ui/sidePanel/components/promptInput/script.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `WebviewToExtensionMessage` | type | `src/ui/sidePanel/components/promptInput/client.ts`, `src/ui/sidePanel/components/promptInput/client/state/composerState.ts`, `src/ui/sidePanel/context/attachmentStagingService.ts`, `src/ui/sidePanel/context/contextMessageHandler.ts`, `src/ui/sidePanel/harnessMessageHandler.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `WorkspaceStorageBannerState` | interface | `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` |
| `ExtensionToWebviewMessage` | type | `src/ui/sidePanel/components/promptInput/client.ts`, `src/ui/sidePanel/context/attachmentStagingService.ts`, `src/ui/sidePanel/context/contextMessageHandler.ts`, `src/ui/sidePanel/conversationMessageHandler.ts`, `src/ui/sidePanel/harnessMessageHandler.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
| `DEFAULT_PROMPT_INPUT_CONFIG` | const | `src/ui/sidePanel/components/promptInput/markup.ts`, `src/ui/sidePanel/components/promptInput/script.ts`, `src/ui/sidePanel/sidePanelProvider.ts` |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/constants.ts` — `UI_TEXT`
- **Internal type-only dependencies:**
  - `src/stateStore/context/contextTypes.ts` — `ContextAttachmentCandidate`, `ContextReference`, `ContextReferenceKind`, `ContextSearchCandidate`, `ContextTrigger`, `InlineMentionSpan`
  - `src/stateStore/lineStore.ts` — `SelectedLineChunk`
  - `src/stateStore/messageTypes.ts` — `PromptOptionValue`, `UserMessage`
<!-- AUTO:DEPS:END -->

- **Runtime Sharing:** Imported by both extension-host TypeScript modules and browser-bundled webview scripts; depends only on shared `UI_TEXT` constants and type-only store imports.

### Webview Messaging
| Direction | Message Types | Key Domain |
|---|---|---|
| `webview -> host` | `ready`, `sendMessage`, `optionAction`, `removeChatSelection`, `openSelection` | Chat composer & line selections |
| `webview -> host` | `searchContext`, `attachContextItem`, `attachDroppedUris`, `openAddContextPicker`, `removeContextItem`, `clearContextItems`, `openContextItem`, `openExternalUrl`, `attachImageData` | Context mentions, tray, link navigation & image attachments |
| `webview -> host` | `selectHarness`, `testHarnessConnection`, `refreshHarnesses`, `setHarnessOption`, `cancelActiveTurn`, `triggerHarnessLogin`, `resolveToolApproval`, `resolveAgentQuestion`, `openDiffPreview`, `runArenaCompare`, `downloadHarnessResponse`, `openHarnessResponseInEditor` | Agent harness lifecycle, approvals, turns & response export |
| `host -> webview` | `syncMessages`, `messageAdded`, `updateConfig`, `syncChatSelections`, `syncAttachedContext`, `contextSearchResults`, `contextItemAttached` | Chat history, config & context sync |
| `host -> webview` | `syncHarnessState`, `turnStarted`, `assistantTextDelta`, `assistantThoughtDelta`, `turnUsageUpdated`, `turnCompleted`, `turnPlanUpdated`, `toolCallUpdated`, `toolApprovalRequested`, `agentQuestionRequested` | Harness state & streaming turn events |

## Invariants & Gotchas
- **Runtime boundary:** Shared contract imported into webview bundles; never import `vscode` or Node modules here, and keep store imports type-only from shared type modules (`src/stateStore/context/contextTypes.ts`, `src/stateStore/lineStore.ts`, `src/stateStore/messageTypes.ts`).
- **Option ID stability:** `DEFAULT_PROMPT_INPUT_CONFIG` option IDs (`add`, `agent`, `default`, `efficiency`, `effort`, `settings`, `mic`) are referenced directly by webview controllers (`optionsController.ts`, `client.ts`) and host option handlers; renaming an ID requires coordinated updates across both runtimes.
- **Barrel export parity:** `HarnessItemConnectionStatus` is exported from this file directly and is not re-exported from `promptInput/index.ts`; consumers outside `promptInput` needing it should import from `./config` or re-export it via `index.ts`.

## Change Coupling
- **Code siblings:** Adding, renaming, or changing fields on `WebviewToExtensionMessage` or `ExtensionToWebviewMessage` requires matching updates in `src/ui/sidePanel/sidePanelProvider.ts`, `src/ui/sidePanel/context/contextMessageHandler.ts`, `src/ui/sidePanel/harnessMessageHandler.ts`, and `src/ui/sidePanel/components/promptInput/client.ts` (and its `client/*` sub-controllers).
- **Barrels:** Public types are re-exported by `src/ui/sidePanel/components/promptInput/index.ts`.
