---
source: src/harness/index.ts
runtime: extension-host
layer: service
domain: harness
tier: minimal
status: active
stability: public-api
summary: Public barrel export for the Universal Agent Harness extension-host runtime, adapters, transport, and MCP server.
keywords: [harness, barrel, adapters, transport, mcp, session-manager]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - AcpHarnessAdapter
  - AgyStreamJsonAdapter
  - AntigravityMetadataSync
  - AntigravityConversationMetadata
  - AntigravityConversationPatch
  - AntigravityMetadataSyncOptions
  - ClaudeStreamJsonAdapter
  - CodexAppServerAdapter
  - CursorStreamJsonAdapter
  - GooseStreamJsonAdapter
  - VsCodeLmAdapter
  - buildSpawnEnv
  - buildSpawnSpec
  - probeCommandVersion
  - resolveExecutable
  - CommandVersionProbeResult
  - ExecutableLaunchKind
  - ResolvedExecutable
  - SpawnSpec
  - HarnessDiagnosticsChannel
  - redactSecrets
  - HarnessRegistry
  - HarnessSessionManager
  - ActiveSessionSnapshot
  - EnsureSessionOptions
  - createDefaultHarnessCapabilities
  - AgentQuestionItem
  - ApprovalDecision
  - ApprovalPromptOption
  - ApprovalResolution
  - ConversationHarnessEvent
  - HarnessAuthMethod
  - HarnessCapabilities
  - HarnessConfigEntry
  - HarnessConnectOptions
  - HarnessId
  - HarnessMcpServerConfig
  - HarnessOptionChoice
  - HarnessProbeResult
  - HarnessProbeStatus
  - HarnessProtocol
  - HarnessSessionConfig
  - HarnessSessionInfo
  - HarnessSlashCommand
  - IHarnessAdapter
  - NormalizedHarnessEvent
  - NormalizedTurnInput
  - NormalizedUsageSnapshot
  - ResolvedHarnessConfig
  - UserQuestionResolution
  - JsonRpcRemoteError
  - JsonRpcStdioTransport
  - JsonRpcErrorObject
  - JsonRpcIncomingRequest
  - JsonRpcNotification
  - JsonRpcStdioTransportOptions
  - ArenaRunner
  - ArenaProgressEvent
  - ArenaRunOptions
  - ArenaRunResult
  - ArenaSide
  - ArenaSideResult
  - buildConversationHistoryPayload
  - compactionTierToIndex
  - computeHistoryBudgetTokens
  - computeHistorySyncPlan
  - estimateTextTokens
  - extractSubstantiveMessages
  - generateCollisionSafeNonce
  - resolveModelContextWindowTokens
  - verifyPrefixIntegrity
  - BuildConversationHistoryInput
  - ConversationHistoryPayload
  - HistoryAttachedImageRef
  - HistoryAttachedLineSnippet
  - HistoryCompactionTier
  - HistoryCompactionTierIndex
  - HistorySyncMode
  - HistorySyncPlan
  - HistorySyncPlanInput
  - HistoryToolSummary
  - HistoryTurnEntry
  - ModelContextWindowCandidate
  - SessionWatermarkState
  - MAX_HANDOFF_DIGEST_BYTES
  - buildCrossHarnessHandoffDigest
  - HandoffSynthesisInput
  - ZolariIdeMcpServer
  - ZolariIdeMcpServerDeps
  - extractAdditionalDirectories
  - extractLocalImageReferences
  - formatPromptSentToHarness
  - translateToAcpContentBlocks
  - translateToXmlEnvelope
  - LocalImageReference
depends_on:
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/adapters/agyStreamJsonAdapter.ts
  - src/harness/adapters/antigravityMetadataSync.ts
  - src/harness/adapters/claudeStreamJsonAdapter.ts
  - src/harness/adapters/codexAppServerAdapter.ts
  - src/harness/adapters/cursorStreamJsonAdapter.ts
  - src/harness/adapters/gooseStreamJsonAdapter.ts
  - src/harness/adapters/vscodeLmAdapter.ts
  - src/harness/arenaRunner.ts
  - src/harness/conversationHistoryTransfer.ts
  - src/harness/crossHarnessHandoff.ts
  - src/harness/executableResolver.ts
  - src/harness/harnessDiagnosticsChannel.ts
  - src/harness/harnessRegistry.ts
  - src/harness/harnessSessionManager.ts
  - src/harness/harnessTypes.ts
  - src/harness/jsonRpcStdioTransport.ts
  - src/harness/mcp/zolariIdeMcpServer.ts
  - src/harness/promptContextTranslator.ts
used_by_count: 5
used_by:
  - src/extension.ts
  - src/ui/sidePanel/conversationMessageHandler.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
  - src/ui/sidePanel/index.ts
  - src/ui/sidePanel/sidePanelProvider.ts
doc_hash: 7d71ae241698
---

# `src/harness/index.ts`

## Purpose
Provides the public barrel export for the Universal Agent Harness extension-host subsystem (`src/harness/`), surfacing all harness adapters, executable resolution, diagnostics, registry/session orchestration, JSON-RPC stdio transport, prompt translation, cross-harness handoff, arena runner, and IDE MCP server APIs.
- **Out of scope:** Adapter implementations (`src/harness/adapters/*`), transport internals (`src/harness/jsonRpcStdioTransport.ts`), session lifecycle management (`src/harness/harnessSessionManager.ts`), and side-panel wiring (`src/ui/sidePanel/harnessMessageHandler.ts`).

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/harness/adapters/acpHarnessAdapter.ts`: `AcpHarnessAdapter`
- From `src/harness/adapters/agyStreamJsonAdapter.ts`: `AgyStreamJsonAdapter`
- From `src/harness/adapters/antigravityMetadataSync.ts`: `AntigravityMetadataSync`
- From `src/harness/adapters/antigravityMetadataSync.ts` *(type-only)*: `AntigravityConversationMetadata`, `AntigravityConversationPatch`, `AntigravityMetadataSyncOptions`
- From `src/harness/adapters/claudeStreamJsonAdapter.ts`: `ClaudeStreamJsonAdapter`
- From `src/harness/adapters/codexAppServerAdapter.ts`: `CodexAppServerAdapter`
- From `src/harness/adapters/cursorStreamJsonAdapter.ts`: `CursorStreamJsonAdapter`
- From `src/harness/adapters/gooseStreamJsonAdapter.ts`: `GooseStreamJsonAdapter`
- From `src/harness/adapters/vscodeLmAdapter.ts`: `VsCodeLmAdapter`
- From `src/harness/executableResolver.ts`: `buildSpawnEnv`, `buildSpawnSpec`, `probeCommandVersion`, `resolveExecutable`
- From `src/harness/executableResolver.ts` *(type-only)*: `CommandVersionProbeResult`, `ExecutableLaunchKind`, `ResolvedExecutable`, `SpawnSpec`
- From `src/harness/harnessDiagnosticsChannel.ts`: `HarnessDiagnosticsChannel`, `redactSecrets`
- From `src/harness/harnessRegistry.ts`: `HarnessRegistry`
- From `src/harness/harnessSessionManager.ts`: `HarnessSessionManager`
- From `src/harness/harnessSessionManager.ts` *(type-only)*: `ActiveSessionSnapshot`, `EnsureSessionOptions`
- From `src/harness/harnessTypes.ts`: `createDefaultHarnessCapabilities`
- From `src/harness/harnessTypes.ts` *(type-only)*: `AgentQuestionItem`, `ApprovalDecision`, `ApprovalPromptOption`, `ApprovalResolution`, `ConversationHarnessEvent`, `HarnessAuthMethod`, `HarnessCapabilities`, `HarnessConfigEntry`, `HarnessConnectOptions`, `HarnessId`, `HarnessMcpServerConfig`, `HarnessOptionChoice`, `HarnessProbeResult`, `HarnessProbeStatus`, `HarnessProtocol`, `HarnessSessionConfig`, `HarnessSessionInfo`, `HarnessSlashCommand`, `IHarnessAdapter`, `NormalizedHarnessEvent`, `NormalizedTurnInput`, `NormalizedUsageSnapshot`, `ResolvedHarnessConfig`, `UserQuestionResolution`
- From `src/harness/jsonRpcStdioTransport.ts`: `JsonRpcRemoteError`, `JsonRpcStdioTransport`
- From `src/harness/jsonRpcStdioTransport.ts` *(type-only)*: `JsonRpcErrorObject`, `JsonRpcIncomingRequest`, `JsonRpcNotification`, `JsonRpcStdioTransportOptions`
- From `src/harness/arenaRunner.ts`: `ArenaRunner`
- From `src/harness/arenaRunner.ts` *(type-only)*: `ArenaProgressEvent`, `ArenaRunOptions`, `ArenaRunResult`, `ArenaSide`, `ArenaSideResult`
- From `src/harness/conversationHistoryTransfer.ts`: `buildConversationHistoryPayload`, `compactionTierToIndex`, `computeHistoryBudgetTokens`, `computeHistorySyncPlan`, `estimateTextTokens`, `extractSubstantiveMessages`, `generateCollisionSafeNonce`, `resolveModelContextWindowTokens`, `verifyPrefixIntegrity`
- From `src/harness/conversationHistoryTransfer.ts` *(type-only)*: `BuildConversationHistoryInput`, `ConversationHistoryPayload`, `HistoryAttachedImageRef`, `HistoryAttachedLineSnippet`, `HistoryCompactionTier`, `HistoryCompactionTierIndex`, `HistorySyncMode`, `HistorySyncPlan`, `HistorySyncPlanInput`, `HistoryToolSummary`, `HistoryTurnEntry`, `ModelContextWindowCandidate`, `SessionWatermarkState`
- From `src/harness/crossHarnessHandoff.ts`: `MAX_HANDOFF_DIGEST_BYTES`, `buildCrossHarnessHandoffDigest`
- From `src/harness/crossHarnessHandoff.ts` *(type-only)*: `HandoffSynthesisInput`
- From `src/harness/mcp/zolariIdeMcpServer.ts`: `ZolariIdeMcpServer`
- From `src/harness/mcp/zolariIdeMcpServer.ts` *(type-only)*: `ZolariIdeMcpServerDeps`
- From `src/harness/promptContextTranslator.ts`: `extractAdditionalDirectories`, `extractLocalImageReferences`, `formatPromptSentToHarness`, `translateToAcpContentBlocks`, `translateToXmlEnvelope`
- From `src/harness/promptContextTranslator.ts` *(type-only)*: `LocalImageReference`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/harness/adapters/acpHarnessAdapter.ts` — `AcpHarnessAdapter`
  - `src/harness/adapters/agyStreamJsonAdapter.ts` — `AgyStreamJsonAdapter`
  - `src/harness/adapters/antigravityMetadataSync.ts` — `AntigravityConversationMetadata`, `AntigravityConversationPatch`, `AntigravityMetadataSync`, `AntigravityMetadataSyncOptions`
  - `src/harness/adapters/claudeStreamJsonAdapter.ts` — `ClaudeStreamJsonAdapter`
  - `src/harness/adapters/codexAppServerAdapter.ts` — `CodexAppServerAdapter`
  - `src/harness/adapters/cursorStreamJsonAdapter.ts` — `CursorStreamJsonAdapter`
  - `src/harness/adapters/gooseStreamJsonAdapter.ts` — `GooseStreamJsonAdapter`
  - `src/harness/adapters/vscodeLmAdapter.ts` — `VsCodeLmAdapter`
  - `src/harness/arenaRunner.ts` — `ArenaProgressEvent`, `ArenaRunner`, `ArenaRunOptions`, `ArenaRunResult`, `ArenaSide`, `ArenaSideResult`
  - `src/harness/conversationHistoryTransfer.ts` — `BuildConversationHistoryInput`, `buildConversationHistoryPayload`, `compactionTierToIndex`, `computeHistoryBudgetTokens`, `computeHistorySyncPlan`, `ConversationHistoryPayload`, `estimateTextTokens`, `extractSubstantiveMessages` *(+14 more)*
  - `src/harness/crossHarnessHandoff.ts` — `buildCrossHarnessHandoffDigest`, `HandoffSynthesisInput`, `MAX_HANDOFF_DIGEST_BYTES`
  - `src/harness/executableResolver.ts` — `buildSpawnEnv`, `buildSpawnSpec`, `CommandVersionProbeResult`, `ExecutableLaunchKind`, `probeCommandVersion`, `ResolvedExecutable`, `resolveExecutable`, `SpawnSpec`
  - `src/harness/harnessDiagnosticsChannel.ts` — `HarnessDiagnosticsChannel`, `redactSecrets`
  - `src/harness/harnessRegistry.ts` — `HarnessRegistry`
  - `src/harness/harnessSessionManager.ts` — `ActiveSessionSnapshot`, `EnsureSessionOptions`, `HarnessSessionManager`
  - `src/harness/harnessTypes.ts` — `AgentQuestionItem`, `ApprovalDecision`, `ApprovalPromptOption`, `ApprovalResolution`, `ConversationHarnessEvent`, `createDefaultHarnessCapabilities`, `HarnessAuthMethod`, `HarnessCapabilities` *(+17 more)*
  - `src/harness/jsonRpcStdioTransport.ts` — `JsonRpcErrorObject`, `JsonRpcIncomingRequest`, `JsonRpcNotification`, `JsonRpcRemoteError`, `JsonRpcStdioTransport`, `JsonRpcStdioTransportOptions`
  - `src/harness/mcp/zolariIdeMcpServer.ts` — `ZolariIdeMcpServer`, `ZolariIdeMcpServerDeps`
  - `src/harness/promptContextTranslator.ts` — `extractAdditionalDirectories`, `extractLocalImageReferences`, `formatPromptSentToHarness`, `LocalImageReference`, `translateToAcpContentBlocks`, `translateToXmlEnvelope`
<!-- AUTO:DEPS:END -->

## Change Coupling
- **Code siblings:** Adding, renaming, or removing public harness runtime classes or types in `src/harness/` or `src/harness/adapters/` requires mirroring the export list here so external callers (`src/extension.ts`, `src/ui/sidePanel/`) stay aligned.
