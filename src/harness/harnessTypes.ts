import type * as vscode from 'vscode';
import type { ContextReference, InlineMentionSpan } from '../stateStore/context';
import type {
	MessageUsageRecord,
	PlanStepRecord,
	PromptOptionValue,
	ToolCallDiff,
	ToolCallKind,
	ToolCallLocation,
	ToolCallStatus,
} from '../stateStore/messageStore';
import type {
	ConversationHistoryPayload,
	HistoryCompactionTier,
	HistoryCompactionTierIndex,
} from './conversationHistoryTransfer';

/** Canonical identifier for a built-in or user-defined custom agent harness. */
export type HarnessId =
	| 'antigravity'
	| 'codex'
	| 'claude'
	| 'copilot'
	| 'gemini'
	| 'opencode'
	| 'cursor'
	| 'goose'
	| 'vscode-lm'
	| `custom:${string}`;

/** Supported wire protocols implemented by Zolari harness adapters. */
export type HarnessProtocol =
	| 'acp'
	| 'codex-app-server'
	| 'claude-stream-json'
	| 'agy-stream-json'
	| 'cursor-stream-json'
	| 'goose-stream-json'
	| 'vscode-lm';

/** Capability flags negotiated at runtime after connecting to a harness. */
export interface HarnessCapabilities {
	streamingText: boolean;
	streamingThoughts: boolean;
	structuredPlans: boolean;
	fileDiffs: boolean;
	interactiveApprovals: boolean;
	canModifyToolInputOnApproval: boolean;
	askUserQuestions: boolean;
	midTurnSteer: boolean;
	midTurnCancel: boolean;
	sessionResume: boolean;
	sessionFork: boolean;
	sessionRollback: boolean;
	sessionList: boolean;
	dynamicModels: boolean;
	/** True when switching `model` takes effect on the live session without respawning. */
	liveModelSwitch: boolean;
	dynamicModes: boolean;
	dynamicEffortLevels: boolean;
	dynamicSlashCommands: boolean;
	imageInput: boolean;
	audioInput: boolean;
	embeddedContextBlocks: boolean;
	multiRootDirs: boolean;
	ideFileSystemCallbacks: boolean;
	ideTerminalCallbacks: boolean;
	mcpServerInjection: boolean;
	contextWindowUsage: boolean;
	costReportingUsd: boolean;
	remoteExecution: boolean;
}

/** Creates a baseline all-false {@link HarnessCapabilities} object for adapters to override. */
export function createDefaultHarnessCapabilities(
	overrides?: Partial<HarnessCapabilities>
): HarnessCapabilities {
	return {
		streamingText: false,
		streamingThoughts: false,
		structuredPlans: false,
		fileDiffs: false,
		interactiveApprovals: false,
		canModifyToolInputOnApproval: false,
		askUserQuestions: false,
		midTurnSteer: false,
		midTurnCancel: false,
		sessionResume: false,
		sessionFork: false,
		sessionRollback: false,
		sessionList: false,
		dynamicModels: false,
		liveModelSwitch: false,
		dynamicModes: false,
		dynamicEffortLevels: false,
		dynamicSlashCommands: false,
		imageInput: false,
		audioInput: false,
		embeddedContextBlocks: false,
		multiRootDirs: false,
		ideFileSystemCallbacks: false,
		ideTerminalCallbacks: false,
		mcpServerInjection: false,
		contextWindowUsage: false,
		costReportingUsd: false,
		remoteExecution: false,
		...overrides,
	};
}

/** Selectable choice entry for dynamically discovered models, modes, or effort levels. */
export interface HarnessOptionChoice {
	id: string;
	label: string;
	description?: string;
	/** Optional input context window size in tokens when advertised by the adapter. */
	maxInputTokens?: number;
}

/** Slash command or skill advertised dynamically by a connected harness. */
export interface HarnessSlashCommand {
	name: string;
	description: string;
	inputHint?: string;
}

/** Authentication method advertised by a harness when login is required. */
export interface HarnessAuthMethod {
	id: string;
	name: string;
	description?: string;
	terminalCommand?: string;
	terminalArgs?: string[];
}

/** Availability status returned by {@link IHarnessAdapter.probe}. */
export type HarnessProbeStatus = 'available' | 'missing' | 'unauthenticated' | 'error';

/** Non-LLM health check result describing whether a harness binary is installed and ready. */
export interface HarnessProbeResult {
	id: HarnessId;
	displayName: string;
	protocol: HarnessProtocol;
	status: HarnessProbeStatus;
	executablePath?: string;
	version?: string;
	errorMessage?: string;
	authMethods?: HarnessAuthMethod[];
}

/** User- or workspace-supplied harness configuration overrides from `zolari.harnesses`. */
export interface HarnessConfigEntry {
	enabled?: boolean;
	displayName?: string;
	protocol?: HarnessProtocol;
	command?: string;
	args?: string[];
	extraArgs?: string[];
	env?: Record<string, string>;
	cwd?: string;
	connectTimeoutMs?: number;
	idleTimeoutMs?: number;
	defaults?: {
		model?: string;
		mode?: string;
		effort?: string;
	};
	loginCommand?: string;
	loginArgs?: string[];
}

/** Concrete, merged launch configuration for a single registered harness. */
export interface ResolvedHarnessConfig {
	id: HarnessId;
	displayName: string;
	enabled: boolean;
	protocol: HarnessProtocol;
	command: string;
	args: string[];
	env: Record<string, string>;
	cwd?: string;
	connectTimeoutMs: number;
	idleTimeoutMs: number;
	defaults: {
		model?: string;
		mode?: string;
		effort?: string;
	};
	loginCommand?: string;
	loginArgs?: string[];
	source: 'builtin' | 'user' | 'workspace';
}

/** MCP server descriptor passed into a harness session when supported. */
export interface HarnessMcpServerConfig {
	name: string;
	type: 'http' | 'stdio';
	url?: string;
	headers?: Record<string, string>;
	command?: string;
	args?: string[];
	env?: Record<string, string>;
}

/** Parameters supplied when spawning and handshaking with a harness process. */
export interface HarnessConnectOptions {
	cwd: string;
	additionalDirectories?: string[];
	env?: Record<string, string>;
	connectTimeoutMs?: number;
}

/** Parameters supplied when creating or resuming a harness conversation session. */
export interface HarnessSessionConfig {
	cwd: string;
	additionalDirectories?: string[];
	modelId?: string;
	modeId?: string;
	effortId?: string;
	mcpServers?: HarnessMcpServerConfig[];
}

/** Live session metadata discovered from `session/new` or `session/load`. */
export interface HarnessSessionInfo {
	sessionId: string;
	models?: readonly HarnessOptionChoice[];
	currentModelId?: string;
	modes?: readonly HarnessOptionChoice[];
	currentModeId?: string;
	effortLevels?: readonly HarnessOptionChoice[];
	currentEffortId?: string;
	slashCommands?: readonly HarnessSlashCommand[];
	/** Maps canonical option keys to vendor-specific ACP configOption IDs when present. */
	configOptionIds?: {
		model?: string;
		mode?: string;
		effort?: string;
	};
}

/** User decision for a cooperative tool-approval prompt. */
export type ApprovalDecision = 'allow_once' | 'allow_session' | 'deny' | 'cancel_turn';

/** Resolution payload sent back to a harness for a pending approval request. */
export interface ApprovalResolution {
	kind: 'approval';
	decision: ApprovalDecision;
	feedback?: string;
	/** Only sent when `capabilities.canModifyToolInputOnApproval === true`. */
	updatedInput?: Record<string, unknown>;
}

/** Resolution payload sent back to a harness for a pending structured user question. */
export interface UserQuestionResolution {
	kind: 'question';
	answers: Record<string, string[]>;
}

/** Normalized prompt payload submitted by Zolari to start a new harness turn. */
export interface NormalizedTurnInput {
	text: string;
	attachedContext?: readonly ContextReference[];
	inlineMentions?: readonly InlineMentionSpan[];
	selectedOptions?: Record<string, PromptOptionValue>;
	/** Structured prior conversation history attached on the wire turn without mutating UI history. */
	historyTransfer?: ConversationHistoryPayload;
	metadata?: Record<string, unknown>;
}

/** Token and context-window usage snapshot emitted during or at the end of a turn. */
export interface NormalizedUsageSnapshot {
	turnUsage?: MessageUsageRecord;
	cumulativeUsage?: MessageUsageRecord;
	contextWindow?: {
		used: number;
		size: number;
	};
	costUsd?: number;
}

/** Option presented in a cooperative tool-approval request. */
export interface ApprovalPromptOption {
	optionId: string;
	decision: ApprovalDecision;
	label: string;
}

/** Single structured question presented by an agent via `ask_user`. */
export interface AgentQuestionItem {
	id: string;
	question: string;
	options: Array<{ id: string; label: string; description?: string }>;
	multiSelect?: boolean;
}

/** Discriminated union of all normalized streaming events emitted by harness adapters. */
export type NormalizedHarnessEvent =
	| {
			type: 'session.ready';
			harnessId: HarnessId;
			session: HarnessSessionInfo;
	  }
	| {
			type: 'turn.started';
			harnessId: HarnessId;
			sessionId: string;
			turnId: string;
	  }
	| {
			type: 'assistant.thought.delta';
			harnessId: HarnessId;
			sessionId: string;
			turnId: string;
			delta: string;
			thoughtId?: string;
	  }
	| {
			type: 'assistant.text.delta';
			harnessId: HarnessId;
			sessionId: string;
			turnId: string;
			delta: string;
			itemId?: string;
	  }
	| {
			type: 'plan.updated';
			harnessId: HarnessId;
			sessionId: string;
			turnId: string;
			steps: PlanStepRecord[];
	  }
	| {
			type: 'tool.started';
			harnessId: HarnessId;
			sessionId: string;
			turnId: string;
			toolCallId: string;
			kind: ToolCallKind;
			title: string;
			status: ToolCallStatus;
			input?: unknown;
			locations?: ToolCallLocation[];
	  }
	| {
			type: 'tool.updated';
			harnessId: HarnessId;
			sessionId: string;
			turnId: string;
			toolCallId: string;
			kind?: ToolCallKind;
			title?: string;
			status?: ToolCallStatus;
			input?: unknown;
			output?: unknown;
			locations?: ToolCallLocation[];
	  }
	| {
			type: 'tool.completed';
			harnessId: HarnessId;
			sessionId: string;
			turnId: string;
			toolCallId: string;
			status: Extract<ToolCallStatus, 'completed' | 'failed'>;
			output?: unknown;
			locations?: ToolCallLocation[];
	  }
	| {
			type: 'diff.proposed' | 'diff.applied';
			harnessId: HarnessId;
			sessionId: string;
			turnId: string;
			toolCallId: string;
			diff: ToolCallDiff;
	  }
	| {
			type: 'interaction.approval_requested';
			harnessId: HarnessId;
			sessionId: string;
			turnId: string;
			requestId: string;
			kind: 'command' | 'fileChange' | 'mcp' | 'url' | 'other';
			title: string;
			details?: string;
			options: ApprovalPromptOption[];
			canModifyInput: boolean;
	  }
	| {
			type: 'interaction.question_requested';
			harnessId: HarnessId;
			sessionId: string;
			turnId: string;
			requestId: string;
			questions: AgentQuestionItem[];
	  }
	| {
			type: 'usage.updated';
			harnessId: HarnessId;
			sessionId: string;
			turnId?: string;
			usage: NormalizedUsageSnapshot;
	  }
	| {
			type: 'history.transferred';
			harnessId: HarnessId;
			sessionId: string;
			turnId: string;
			mode: 'delta' | 'full';
			turnCount: number;
			compactionTier: HistoryCompactionTier;
			compactionTierIndex: HistoryCompactionTierIndex;
			targetBudgetTokens: number;
	  }
	| {
			type: 'turn.completed';
			harnessId: HarnessId;
			sessionId: string;
			turnId: string;
			status: 'success' | 'cancelled' | 'error';
			finalText?: string;
			references?: ContextReference[];
			error?: string;
	  }
	| {
			type: 'harness.auth_required';
			harnessId: HarnessId;
			authMethods: HarnessAuthMethod[];
			terminalLoginCommand?: string;
			message?: string;
	  }
	| {
			type: 'harness.error';
			harnessId: HarnessId;
			sessionId?: string;
			turnId?: string;
			message: string;
			fatal?: boolean;
	  };

/** Normalized harness event tagged with its owning Zolari conversation thread ID. */
export interface ConversationHarnessEvent {
	conversationId: string;
	event: NormalizedHarnessEvent;
}

/**
 * Unified adapter contract implemented by every Zolari wire-protocol driver
 * (ACP, Codex app-server, Claude stream-json, Antigravity stream-json, VS Code LM).
 */
export interface IHarnessAdapter {
	readonly id: HarnessId;
	readonly displayName: string;
	readonly protocol: HarnessProtocol;

	/** Detects binary availability, version, and auth health without invoking an LLM. */
	probe(): Promise<HarnessProbeResult>;

	/** Spawns or connects to the persistent harness runtime and negotiates capabilities. */
	connect(options: HarnessConnectOptions): Promise<HarnessCapabilities>;

	/** Creates a fresh conversation session on the connected harness. */
	startSession(config: HarnessSessionConfig): Promise<HarnessSessionInfo>;

	/** Resumes or reloads an existing external session ID when supported. */
	resumeSession?(
		sessionId: string,
		config: HarnessSessionConfig
	): Promise<HarnessSessionInfo>;

	/** Forks an existing conversation session into a new branch when supported. */
	forkSession?(sessionId: string): Promise<HarnessSessionInfo>;

	/** Rewinds conversation history before a specified turn ID when supported. */
	rollbackSession?(sessionId: string, beforeTurnId: string): Promise<void>;

	/** Dynamically updates model, mode, reasoning effort, or vendor config option. */
	setSessionOption(
		sessionId: string,
		key: 'model' | 'mode' | 'effort' | string,
		value: string | boolean
	): Promise<void>;

	/** Sends a normalized user prompt turn and returns the assigned turn ID. */
	sendTurn(sessionId: string, input: NormalizedTurnInput): Promise<{ turnId: string }>;

	/** Injects live steering instructions into an active turn when supported. */
	steerTurn?(sessionId: string, turnId: string, text: string): Promise<void>;

	/** Cancels an in-flight turn without tearing down the persistent harness process. */
	cancelTurn(sessionId: string, turnId?: string): Promise<void>;

	/** Answers a pending cooperative tool approval or agent question request. */
	resolveInteraction(
		requestId: string,
		resolution: ApprovalResolution | UserQuestionResolution
	): Promise<void>;

	/** Subscribes to normalized streaming events emitted by the adapter. */
	onEvent(listener: (event: NormalizedHarnessEvent) => void): vscode.Disposable;

	/** Cleanly closes stdin and terminates any underlying child process. */
	dispose(): Promise<void>;
}
