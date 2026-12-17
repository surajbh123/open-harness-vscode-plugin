# `src/harness/harnessTypes.ts`

## Purpose
Defines the vendor-neutral TypeScript contracts, capability flags, session descriptors, normalized streaming events, and `IHarnessAdapter` interface shared by all Zolari agent harness drivers.

## Key Types & Exports
- `HarnessId`: `'antigravity' | 'codex' | 'claude' | 'copilot' | 'gemini' | 'opencode' | 'cursor' | 'vscode-lm' | 'custom:${string}'`
- `HarnessProtocol`: `'acp' | 'codex-app-server' | 'claude-stream-json' | 'agy-stream-json' | 'cursor-stream-json' | 'vscode-lm'`
- `HarnessCapabilities` & `createDefaultHarnessCapabilities(overrides?)`: 27 boolean flags negotiated at runtime (streaming text/thoughts, plans, diffs, approvals, tool-input modification, `ask_user`, mid-turn steer/cancel, session resume/fork/rollback/list, dynamic models/modes/effort/slash commands, image/audio/embedded context, multi-root dirs, IDE FS/terminal callbacks, MCP injection, usage/cost reporting, remote execution).
- `HarnessOptionChoice`, `HarnessSlashCommand`, `HarnessAuthMethod`, `HarnessProbeStatus`, `HarnessProbeResult`
- `HarnessConfigEntry` & `ResolvedHarnessConfig`: merged user/preset/workspace launch config (`command`, `args`, `env`, `cwd`, `connectTimeoutMs`, `idleTimeoutMs`, `defaults`, `loginCommand`, `loginArgs`, `source`).
- `HarnessMcpServerConfig`, `HarnessConnectOptions`, `HarnessSessionConfig`, `HarnessSessionInfo` (including `configOptionIds` mapping canonical `model`/`mode`/`effort` keys to vendor ACP config IDs).
- `ApprovalDecision`, `ApprovalPromptOption`, `ApprovalResolution`, `AgentQuestionItem`, `UserQuestionResolution`
- `NormalizedTurnInput`, `NormalizedUsageSnapshot`
- `NormalizedHarnessEvent`: discriminated union covering `session.ready`, `turn.started`, `assistant.thought.delta`, `assistant.text.delta`, `plan.updated`, `tool.started`, `tool.updated`, `tool.completed`, `diff.proposed`, `diff.applied`, `interaction.approval_requested`, `interaction.question_requested`, `usage.updated`, `turn.completed`, `harness.auth_required`, and `harness.error`.
- `IHarnessAdapter`: unified adapter contract (`probe`, `connect`, `startSession`, optional `resumeSession`/`forkSession`/`rollbackSession`, `setSessionOption`, `sendTurn`, optional `steerTurn`, `cancelTurn`, `resolveInteraction`, `onEvent`, `dispose`).
