# `src/harness/index.ts`

## Purpose
Public barrel export for the Universal Agent Harness extension-host runtime (`src/harness/`).

## Exports
- **Adapters & Metadata Sync**: `AcpHarnessAdapter`, `AgyStreamJsonAdapter`, `AntigravityMetadataSync` (and types `AntigravityConversationMetadata`, `AntigravityConversationPatch`, `AntigravityMetadataSyncOptions`), `ClaudeStreamJsonAdapter`, `CodexAppServerAdapter`, `CursorStreamJsonAdapter`, `VsCodeLmAdapter`
- **Executable Resolution**: `resolveExecutable`, `buildSpawnSpec`, `probeCommandVersion`, and types (`CommandVersionProbeResult`, `ExecutableLaunchKind`, `ResolvedExecutable`, `SpawnSpec`)
- **Diagnostics**: `HarnessDiagnosticsChannel`, `redactSecrets`
- **Registry & Session Orchestration**: `HarnessRegistry`, `HarnessSessionManager`, `ActiveSessionSnapshot`
- **Contracts & Types**: `createDefaultHarnessCapabilities` and all normalized harness types (`HarnessId`, `HarnessProtocol`, `HarnessCapabilities`, `HarnessOptionChoice`, `HarnessSlashCommand`, `HarnessAuthMethod`, `HarnessProbeResult`, `HarnessProbeStatus`, `HarnessConfigEntry`, `ResolvedHarnessConfig`, `HarnessMcpServerConfig`, `HarnessConnectOptions`, `HarnessSessionConfig`, `HarnessSessionInfo`, `ApprovalDecision`, `ApprovalPromptOption`, `ApprovalResolution`, `UserQuestionResolution`, `AgentQuestionItem`, `NormalizedTurnInput`, `NormalizedUsageSnapshot`, `NormalizedHarnessEvent`, `IHarnessAdapter`)
- **Transport**: `JsonRpcStdioTransport`, `JsonRpcRemoteError`, and transport types (`JsonRpcErrorObject`, `JsonRpcIncomingRequest`, `JsonRpcNotification`, `JsonRpcStdioTransportOptions`)
- **Prompt Translation**: `translateToAcpContentBlocks`, `translateToXmlEnvelope`, `extractAdditionalDirectories`
- **Multi-Harness Differentiators**: `ZolariIdeMcpServer` (`ZolariIdeMcpServerDeps`), `buildCrossHarnessHandoffDigest` (`MAX_HANDOFF_DIGEST_BYTES`, `HandoffSynthesisInput`), `ArenaRunner` (`ArenaSide`, `ArenaSideResult`, `ArenaRunResult`, `ArenaProgressEvent`, `ArenaRunOptions`)
