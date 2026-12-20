---
source: src/harness/harnessTypes.ts
runtime: extension-host
layer: shared-types
domain: harness
tier: standard
status: active
stability: public-api
summary: Defines vendor-neutral TypeScript contracts, 27-flag runtime capability matrix, normalized streaming event union, and unified IHarnessAdapter interface for all Zolari agent harness drivers.
keywords: [harness-types, harness-adapter, capabilities, normalized-events, protocol, approvals, session]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - HarnessId
  - HarnessProtocol
  - HarnessCapabilities
  - createDefaultHarnessCapabilities
  - HarnessOptionChoice
  - HarnessSlashCommand
  - HarnessAuthMethod
  - HarnessProbeStatus
  - HarnessProbeResult
  - HarnessConfigEntry
  - ResolvedHarnessConfig
  - HarnessMcpServerConfig
  - HarnessConnectOptions
  - HarnessSessionConfig
  - HarnessSessionInfo
  - ApprovalDecision
  - ApprovalResolution
  - UserQuestionResolution
  - NormalizedTurnInput
  - NormalizedUsageSnapshot
  - ApprovalPromptOption
  - AgentQuestionItem
  - NormalizedHarnessEvent
  - ConversationHarnessEvent
  - IHarnessAdapter
depends_on: []
type_depends_on:
  - src/harness/conversationHistoryTransfer.ts
  - src/stateStore/context/index.ts
  - src/stateStore/messageStore.ts
used_by_count: 19
used_by:
  - src/extension.ts
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/adapters/agyStreamJsonAdapter.ts
  - src/harness/adapters/claudeStreamJsonAdapter.ts
  - src/harness/adapters/codexAppServerAdapter.ts
  - src/harness/adapters/cursorStreamJsonAdapter.ts
  - src/harness/adapters/gooseStreamJsonAdapter.ts
  - src/harness/adapters/vscodeLmAdapter.ts
  - src/harness/arenaRunner.ts
  - src/harness/crossHarnessHandoff.ts
doc_hash: d40aa8a0afaf
---

# `src/harness/harnessTypes.ts`

## Purpose
Defines the vendor-neutral TypeScript domain contracts, runtime capability matrix, configuration schemas, normalized streaming event discriminated union, and `IHarnessAdapter` interface implemented by every Zolari agent harness driver.
- **Out of scope:** Protocol-specific wire parsing (`src/harness/adapters/*`), process spawning (`src/harness/executableResolver.ts`, `src/harness/jsonRpcStdioTransport.ts`), config loading/trust gating (`src/harness/harnessRegistry.ts`), and session pooling (`src/harness/harnessSessionManager.ts`).

## Public Contract & References
### Behaviour & Side Effects
- `createDefaultHarnessCapabilities(overrides?)`: Pure factory returning a baseline all-`false` 27-flag `HarnessCapabilities` record merged with caller-supplied overrides so adapters opt in explicitly to only the features negotiated at runtime.
- `HarnessId`: Supports 9 built-in harness IDs (`antigravity`, `codex`, `claude`, `copilot`, `gemini`, `opencode`, `cursor`, `goose`, `vscode-lm`) plus arbitrary `custom:${string}` IDs from user or workspace settings.
- `HarnessProtocol`: Enumerates the 7 wire protocols (`acp`, `codex-app-server`, `claude-stream-json`, `agy-stream-json`, `cursor-stream-json`, `goose-stream-json`, `vscode-lm`).
- `HarnessSessionInfo.configOptionIds`: Maps canonical Zolari option keys (`model`, `mode`, `effort`) to vendor-specific ACP `configOptions` identifiers when advertised by an agent.
- `ApprovalResolution.updatedInput`: Optional modified tool input payload that adapters must only forward when `capabilities.canModifyToolInputOnApproval === true`.
- `NormalizedHarnessEvent`: 15-variant discriminated union covering session readiness (`session.ready`), turn lifecycle (`turn.started`, `turn.completed`), streaming deltas (`assistant.thought.delta`, `assistant.text.delta`), plans (`plan.updated`), tool execution (`tool.started`, `tool.updated`, `tool.completed`), file diffs (`diff.proposed`, `diff.applied`), cooperative interactions (`interaction.approval_requested`, `interaction.question_requested`), usage (`usage.updated`), auth prompts (`harness.auth_required`), and errors (`harness.error`).
- `IHarnessAdapter`: Unified lifecycle and turn contract (`probe`, `connect`, `startSession`, optional `resumeSession` / `forkSession` / `rollbackSession`, `setSessionOption`, `sendTurn`, optional `steerTurn`, `cancelTurn`, `resolveInteraction`, `onEvent`, `dispose`).

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `HarnessId` | type | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/arenaRunner.ts`, *(+7 more)* |
| `HarnessProtocol` | type | `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts` |
| `HarnessCapabilities` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/harnessSessionManager.ts`, *(+1 more)* |
| `createDefaultHarnessCapabilities` | `(overrides?: Partial<HarnessCapabilities>) -> HarnessCapabilities` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter`, `AcpHarnessAdapter.parseInitializeCapabilities()`); `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.connect()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.connect()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.connect()`); `src/harness/adapters/cursorStreamJsonAdapter.ts` (`CursorStreamJsonAdapter.connect()`); `src/harness/adapters/gooseStreamJsonAdapter.ts` (`GooseStreamJsonAdapter.connect()`); *(+2 more files)* |
| `HarnessOptionChoice` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts` |
| `HarnessSlashCommand` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts` |
| `HarnessAuthMethod` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/stateStore/conversationRuntimeRegistry.ts` |
| `HarnessProbeStatus` | type | _local / re-exported_ |
| `HarnessProbeResult` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/harnessRegistry.ts` |
| `HarnessConfigEntry` | interface | `src/harness/harnessRegistry.ts` |
| `ResolvedHarnessConfig` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/harnessRegistry.ts` |
| `HarnessMcpServerConfig` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/harnessSessionManager.ts`, `src/harness/mcp/zolariIdeMcpServer.ts` |
| `HarnessConnectOptions` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts` |
| `HarnessSessionConfig` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts` |
| `HarnessSessionInfo` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/harnessSessionManager.ts` |
| `ApprovalDecision` | type | `src/harness/adapters/acpHarnessAdapter.ts` |
| `ApprovalResolution` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/harnessSessionManager.ts`, *(+1 more)* |
| `UserQuestionResolution` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/harnessSessionManager.ts`, *(+1 more)* |
| `NormalizedTurnInput` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/arenaRunner.ts`, *(+3 more)* |
| `NormalizedUsageSnapshot` | interface | _local / re-exported_ |
| `ApprovalPromptOption` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts` |
| `AgentQuestionItem` | interface | `src/harness/adapters/codexAppServerAdapter.ts` |
| `NormalizedHarnessEvent` | type | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/arenaRunner.ts`, *(+1 more)* |
| `ConversationHarnessEvent` | interface | `src/harness/harnessSessionManager.ts`, `src/ui/sidePanel/harnessMessageHandler.ts` |
| `IHarnessAdapter` | interface | `src/harness/adapters/acpHarnessAdapter.ts`, `src/harness/adapters/agyStreamJsonAdapter.ts`, `src/harness/adapters/claudeStreamJsonAdapter.ts`, `src/harness/adapters/codexAppServerAdapter.ts`, `src/harness/adapters/cursorStreamJsonAdapter.ts`, `src/harness/adapters/gooseStreamJsonAdapter.ts`, `src/harness/adapters/vscodeLmAdapter.ts`, `src/harness/arenaRunner.ts`, *(+2 more)* |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **Internal type-only dependencies:**
  - `src/harness/conversationHistoryTransfer.ts` — `ConversationHistoryPayload`, `HistoryCompactionTier`, `HistoryCompactionTierIndex`
  - `src/stateStore/context/index.ts` — `ContextReference`, `InlineMentionSpan`
  - `src/stateStore/messageStore.ts` — `MessageUsageRecord`, `PlanStepRecord`, `PromptOptionValue`, `ToolCallDiff`, `ToolCallKind`, `ToolCallLocation`, `ToolCallStatus`
- **External type-only packages:** `vscode`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** Type-only import of `vscode.Disposable` for `IHarnessAdapter.onEvent`.
- **State & Storage:** Pure types and a stateless factory function; no persistence or runtime side effects.

## Design Decisions (Why)
- **Default-false capability matrix:** Requiring adapters to declare supported features via `createDefaultHarnessCapabilities(overrides)` prevents the UI and session manager from assuming unsupported behaviors (such as `sessionResume`, `midTurnSteer`, or `mcpServerInjection`) when integrating new CLIs.
- **Protocol-agnostic event normalization:** Normalizing all 7 vendor wire formats into `NormalizedHarnessEvent` isolates `HarnessSessionManager`, `MessageStore`, `ArenaRunner`, and the side panel UI from vendor protocol churn.

## Invariants & Gotchas
- **Type-only `vscode` import:** Imports `type * as vscode from 'vscode'`; adding runtime `vscode` values here would turn this contract module into a runtime host dependency.
- **Canonical vs. vendor option keys:** `IHarnessAdapter.setSessionOption` accepts canonical `'model' | 'mode' | 'effort'` keys as well as arbitrary vendor strings; adapters using ACP `configOptions` must resolve canonical keys via `HarnessSessionInfo.configOptionIds`.
- **Optional adapter methods must match capabilities:** Optional methods on `IHarnessAdapter` (`resumeSession`, `forkSession`, `rollbackSession`, `steerTurn`) must correspond to their boolean flags in `HarnessCapabilities` (`sessionResume`, `sessionFork`, `sessionRollback`, `midTurnSteer`).

## Change Coupling
- **Code siblings:** Adding or renaming `HarnessProtocol` variants requires matching updates in `src/harness/harnessRegistry.ts` (`instantiateAdapter`), `package.json` (`zolari.harnesses` protocol enum), and the corresponding adapter under `src/harness/adapters/`.
- **Event consumers:** Changing `NormalizedHarnessEvent` variants or fields requires updating `src/harness/harnessSessionManager.ts`, `src/harness/arenaRunner.ts`, all adapters under `src/harness/adapters/`, and side panel harness controllers.
- **Message store types:** Reuses `MessageUsageRecord`, `PlanStepRecord`, `PromptOptionValue`, `ToolCallDiff`, `ToolCallKind`, `ToolCallLocation`, and `ToolCallStatus` from `src/stateStore/messageStore.ts`, plus `ContextReference` and `InlineMentionSpan` from `src/stateStore/context/`.
