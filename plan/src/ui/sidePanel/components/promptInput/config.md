# `src/ui/sidePanel/components/promptInput/config.ts`

## Purpose
Defines declarative configuration types, default composer options, and typed webview ↔ extension IPC message unions for the `promptInput` component, including dynamic agent harness state and streaming turn events.

## Exports
- Types & Interfaces:
  - `PromptOptionVariant`: `'dashed' | 'pill' | 'dropdown' | 'icon'`
  - `ContextDisplayMode`: `'both' | 'tray' | 'chips'`
  - `HarnessConnectionState`: `'disconnected' | 'connecting' | 'ready' | 'auth_required' | 'error'`
  - `HarnessItemConnectionStatus`: `'untested' | 'testing' | 'ready' | 'auth_required' | 'error'`
  - `HarnessSummaryView` (includes optional `connectionStatus` and `connectionError`), `HarnessOptionChoiceView`, `HarnessAuthMethodView`, `HarnessCapabilitiesView`, `ToolCallViewModel`, `ToolApprovalViewModel`, `AgentQuestionViewModel`, `TurnUsageSnapshot`, `HarnessStateSnapshot` (includes optional `isRefreshingHarnesses`)
  - `PromptOptionItem`, `PromptHeaderHint`, `PromptInputConfig`
  - `WebviewToExtensionMessage`: existing context/message/option variants plus `selectHarness`, `testHarnessConnection`, `refreshHarnesses`, `setHarnessOption`, `cancelActiveTurn`, `triggerHarnessLogin`, `resolveToolApproval`, `resolveAgentQuestion`, `openDiffPreview`, `attachImageData`, and `runArenaCompare`.
  - `ExtensionToWebviewMessage`: existing sync/context variants plus `syncHarnessState`, `turnStarted`, `assistantTextDelta`, `assistantThoughtDelta`, `turnUsageUpdated`, `turnCompleted`, `turnPlanUpdated`, `toolCallUpdated`, `toolApprovalRequested`, and `agentQuestionRequested`.
- Constants:
  - `DEFAULT_PROMPT_INPUT_CONFIG`: configures `contextDisplayMode: 'chips'`, `topOptions` (`+ Add` dashed, `Agent` dropdown, `Default` mode dropdown), `footerLeftOptions` (`efficiency` Model dropdown, `effort` Reasoning Effort dropdown, `settings` icon), and `footerRightActions` (`mic` icon).
