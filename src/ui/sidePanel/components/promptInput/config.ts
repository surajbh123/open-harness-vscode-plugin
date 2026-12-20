import { UI_TEXT } from '../../../../constants';
import type {
	ContextAttachmentCandidate,
	ContextReference,
	ContextReferenceKind,
	ContextSearchCandidate,
	ContextTrigger,
	InlineMentionSpan,
} from '../../../../stateStore/context/contextTypes';
import type { SelectedLineChunk } from '../../../../stateStore/lineStore';
import type { PromptOptionValue, UserMessage } from '../../../../stateStore/messageTypes';

export type PromptOptionVariant = 'dashed' | 'pill' | 'dropdown' | 'icon';
export type ContextDisplayMode = 'both' | 'tray' | 'chips';

/** Connection lifecycle state reported by the active agent harness to the webview. */
export type HarnessConnectionState =
	| 'disconnected'
	| 'connecting'
	| 'ready'
	| 'auth_required'
	| 'error';

/** Per-harness connection verification state shown in the Agent Harness dropdown. */
export type HarnessItemConnectionStatus =
	| 'untested'
	| 'testing'
	| 'ready'
	| 'auth_required'
	| 'error';

/** Discovery summary for a single configured agent harness shown in the Agent dropdown. */
export interface HarnessSummaryView {
	id: string;
	displayName: string;
	status: 'available' | 'not_installed' | 'error';
	version?: string;
	error?: string;
	connectionStatus?: HarnessItemConnectionStatus;
	connectionError?: string;
}

/** Selectable choice entry for dynamic model, mode, or effort dropdown menus. */
export interface HarnessOptionChoiceView {
	id: string;
	label: string;
	description?: string;
	maxInputTokens?: number;
}

/** Authentication method offered by a harness when login is required. */
export interface HarnessAuthMethodView {
	id: string;
	name: string;
	description?: string;
}

/** Subset of harness capabilities used by the webview composer UI. */
export interface HarnessCapabilitiesView {
	midTurnCancel: boolean;
	midTurnSteer: boolean;
	dynamicModels: boolean;
	dynamicModes: boolean;
	dynamicEffortLevels: boolean;
	remoteExecution: boolean;
	imageInput: boolean;
	audioInput: boolean;
	contextWindowUsage: boolean;
}

/** Tool call card view model streamed to the webview for `#message-list`. */
export interface ToolCallViewModel {
	toolCallId: string;
	kind: 'read' | 'edit' | 'command' | 'search' | 'mcp' | 'subagent' | 'other';
	title: string;
	status: 'pending' | 'running' | 'completed' | 'failed';
	locations?: Array<{
		path: string;
		line?: number;
		displayPath?: string;
		verified?: boolean;
	}>;
	hasDiff?: boolean;
	diffFilePath?: string;
	inputPreview?: string;
	outputPreview?: string;
}

/** Cooperative tool approval prompt view model rendered inline in `#message-list`. */
export interface ToolApprovalViewModel {
	requestId: string;
	kind: 'command' | 'fileChange' | 'mcp' | 'url' | 'other';
	title: string;
	details?: string;
	options: Array<{
		optionId: string;
		decision: 'allow_once' | 'allow_session' | 'deny' | 'cancel_turn';
		label: string;
	}>;
	canModifyInput: boolean;
}

/** Structured multi-choice question prompt view model rendered inline in `#message-list`. */
export interface AgentQuestionViewModel {
	requestId: string;
	questions: Array<{
		id: string;
		question: string;
		options: Array<{ id: string; label: string; description?: string }>;
		multiSelect?: boolean;
	}>;
}

/** Normalized usage snapshot pushed to the webview during or after a turn. */
export interface TurnUsageSnapshot {
	inputTokens: number;
	cachedInputTokens: number;
	outputTokens: number;
	reasoningTokens?: number;
	costUsd?: number;
	contextWindowUsed?: number;
	contextWindowSize?: number;
}

/** Queued mid-turn harness or model switch waiting for the active turn to finish. */
export interface QueuedSwitchView {
	harnessId?: string;
	harnessDisplayName?: string;
	modelId?: string;
	modelLabel?: string;
}

/** Full harness state snapshot pushed to the webview via `syncHarnessState`. */
export interface HarnessStateSnapshot {
	conversationId?: string;
	switchGeneration?: number;
	activeHarnessId?: string;
	availableHarnesses: HarnessSummaryView[];
	capabilities: HarnessCapabilitiesView;
	models: HarnessOptionChoiceView[];
	currentModelId?: string;
	modes: HarnessOptionChoiceView[];
	currentModeId?: string;
	effortLevels: HarnessOptionChoiceView[];
	currentEffortId?: string;
	slashCommands: Array<{ name: string; description: string }>;
	connectionState: HarnessConnectionState;
	authMethods?: HarnessAuthMethodView[];
	errorMessage?: string;
	activeTurn?: {
		messageId: string;
		turnId: string;
		harnessId: string;
	};
	queuedSwitch?: QueuedSwitchView;
	previousHarnessId?: string;
	previousHarnessDisplayName?: string;
	contextWindow?: { used: number; size: number };
	isRefreshingHarnesses?: boolean;
}

export interface PromptOptionItem {
	id: string;
	label?: string;
	icon?: string;
	variant: PromptOptionVariant;
	tooltip?: string;
	choices?: string[];
	value?: PromptOptionValue;
	enabled?: boolean;
}

export interface PromptHeaderHint {
	text: string;
	shortcut?: string;
	showStatusDot?: boolean;
}

export interface PromptInputConfig {
	placeholder: string;
	headerHint?: PromptHeaderHint;
	contextDisplayMode?: ContextDisplayMode;
	topOptions: PromptOptionItem[];
	footerLeftOptions: PromptOptionItem[];
	footerRightActions: PromptOptionItem[];
}

export type WebviewToExtensionMessage =
	| { type: 'ready' }
	| {
			type: 'sendMessage';
			conversationId?: string;
			text: string;
			inlineMentions?: InlineMentionSpan[];
			selectedOptions?: Record<string, PromptOptionValue>;
	  }
	| {
			type: 'executeLocalSlashCommand';
			conversationId?: string;
			command: string;
			args: string;
	  }
	| {
			type: 'optionAction';
			optionId: string;
			value?: PromptOptionValue;
	  }
	| {
			type: 'removeChatSelection';
			conversationId?: string;
			chunkId: string;
	  }
	| {
			type: 'openSelection';
			fileName: string;
			startLine: number;
			endLine: number;
	  }
	| {
			type: 'searchContext';
			requestId: number;
			trigger: ContextTrigger;
			query: string;
	  }
	| {
			type: 'attachContextItem';
			conversationId?: string;
			item: ContextAttachmentCandidate;
			insertInline?: boolean;
			pendingMentionId?: string;
	  }
	| {
			type: 'attachDroppedUris';
			conversationId?: string;
			uris: string[];
	  }
	| {
			type: 'openAddContextPicker';
			conversationId?: string;
	  }
	| {
			type: 'removeContextItem';
			conversationId?: string;
			itemId: string;
	  }
	| {
			type: 'clearContextItems';
			conversationId?: string;
	  }
	| {
			type: 'openContextItem';
			kind: ContextReferenceKind;
			path: string;
			startLine?: number;
			endLine?: number;
	  }
	| {
			type: 'openExternalUrl';
			url: string;
	  }
	| {
			type: 'selectHarness';
			conversationId?: string;
			harnessId: string;
			forceCancelActiveTurn?: boolean;
	  }
	| {
			type: 'cancelQueuedSwitch';
			conversationId?: string;
	  }
	| {
			type: 'revertFailedHarnessSwitch';
			conversationId?: string;
	  }
	| {
			type: 'testHarnessConnection';
			harnessId: string;
	  }
	| {
			type: 'refreshHarnesses';
	  }
	| {
			type: 'setHarnessOption';
			conversationId?: string;
			key: 'model' | 'mode' | 'effort' | string;
			value: string | boolean;
			forceCancelActiveTurn?: boolean;
	  }
	| {
			type: 'cancelActiveTurn';
			conversationId?: string;
			turnId?: string;
	  }
	| {
			type: 'triggerHarnessLogin';
			harnessId: string;
			authMethodId?: string;
	  }
	| {
			type: 'resolveToolApproval';
			conversationId?: string;
			requestId: string;
			decision: 'allow_once' | 'allow_session' | 'deny' | 'cancel_turn';
			feedback?: string;
			updatedInput?: Record<string, unknown>;
	  }
	| {
			type: 'resolveAgentQuestion';
			conversationId?: string;
			requestId: string;
			answers: Record<string, string[]>;
	  }
	| {
			type: 'openDiffPreview';
			conversationId?: string;
			toolCallId: string;
	  }
	| {
			type: 'attachImageData';
			conversationId?: string;
			displayName: string;
			mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
			base64Data: string;
			width?: number;
			height?: number;
	  }
	| {
			type: 'openImagePicker';
			conversationId?: string;
	  }
	| {
			type: 'attachPastedText';
			conversationId?: string;
			text: string;
	  }
	| {
			type: 'attachDroppedFileData';
			conversationId?: string;
			displayName: string;
			content: string;
	  }
	| {
			type: 'runArenaCompare';
			conversationId?: string;
			leftHarnessId: string;
			rightHarnessId: string;
			text: string;
	  }
	| {
			type: 'downloadHarnessResponse';
			conversationId?: string;
			messageId: string;
			fallbackText?: string;
			harnessId?: string;
			contentKind?: 'prompt' | 'response';
	  }
	| {
			type: 'openHarnessResponseInEditor';
			conversationId?: string;
			messageId: string;
			fallbackText?: string;
			harnessId?: string;
			contentKind?: 'prompt' | 'response';
	  }
	| {
			type: 'requestRenameConversation';
			conversationId?: string;
	  }
	| {
			type: 'requestWorkspaceTrust';
	  };

/** Workspace storage and trust banner state synchronized from the extension host. */
export interface WorkspaceStorageBannerState {
	storageMode: 'workspace' | 'ephemeral-window' | 'memory-only';
	isTrusted: boolean;
	quotaWarning?: {
		usedBytes: number;
		limitBytes: number;
	};
}

export type ExtensionToWebviewMessage =
	| {
			type: 'activeConversationChanged';
			conversationId: string;
			switchGeneration: number;
			title: string;
			titleSource?: 'default' | 'auto' | 'manual';
			isEmptyDraft: boolean;
			isStreaming?: boolean;
	  }
	| {
			type: 'focusPromptInput';
			pulse?: boolean;
	  }
	| {
			type: 'evictConversationDraft';
			conversationId: string;
	  }
	| {
			type: 'syncWorkspaceStorageState';
			storageMode: 'workspace' | 'ephemeral-window' | 'memory-only';
			isTrusted: boolean;
			quotaWarning?: {
				usedBytes: number;
				limitBytes: number;
			};
	  }
	| {
			type: 'syncMessages';
			conversationId?: string;
			switchGeneration?: number;
			syncedDeltaSeqByMessageId?: Record<string, number>;
			messages: readonly UserMessage[];
	  }
	| {
			type: 'messageAdded';
			conversationId?: string;
			switchGeneration?: number;
			message: UserMessage;
	  }
	| {
			type: 'messageUpdated';
			conversationId?: string;
			switchGeneration?: number;
			message: UserMessage;
	  }
	| {
			type: 'messageRemoved';
			conversationId?: string;
			switchGeneration?: number;
			messageId: string;
	  }
	| { type: 'updateConfig'; config: PromptInputConfig }
	| {
			type: 'syncChatSelections';
			conversationId?: string;
			selections: readonly SelectedLineChunk[];
	  }
	| {
			type: 'syncAttachedContext';
			conversationId?: string;
			items: readonly ContextReference[];
	  }
	| {
			type: 'contextSearchResults';
			requestId: number;
			trigger: ContextTrigger;
			folders: ContextSearchCandidate[];
			files: ContextSearchCandidate[];
			lines: ContextSearchCandidate[];
	  }
	| {
			type: 'contextItemAttached';
			conversationId?: string;
			item: ContextReference;
			insertInline?: boolean;
			pendingMentionId?: string;
	  }
	| ({ type: 'syncHarnessState' } & HarnessStateSnapshot)
	| {
			type: 'turnStarted';
			conversationId?: string;
			switchGeneration?: number;
			deltaSeq?: number;
			messageId: string;
			turnId: string;
			harnessId: string;
			message?: UserMessage;
	  }
	| {
			type: 'assistantTextDelta';
			conversationId?: string;
			switchGeneration?: number;
			deltaSeq?: number;
			messageId: string;
			delta: string;
	  }
	| {
			type: 'assistantThoughtDelta';
			conversationId?: string;
			switchGeneration?: number;
			deltaSeq?: number;
			messageId: string;
			delta: string;
	  }
	| {
			type: 'turnUsageUpdated';
			conversationId?: string;
			switchGeneration?: number;
			messageId?: string;
			usage: TurnUsageSnapshot;
	  }
	| {
			type: 'turnCompleted';
			conversationId?: string;
			switchGeneration?: number;
			deltaSeq?: number;
			messageId: string;
			turnId: string;
			status: 'completed' | 'cancelled' | 'interrupted' | 'error';
			finalMessage?: UserMessage;
			errorMessage?: string;
	  }
	| {
			type: 'turnPlanUpdated';
			conversationId?: string;
			switchGeneration?: number;
			deltaSeq?: number;
			messageId: string;
			steps: Array<{ title: string; status: string }>;
	  }
	| {
			type: 'toolCallUpdated';
			conversationId?: string;
			switchGeneration?: number;
			deltaSeq?: number;
			messageId: string;
			toolCall: ToolCallViewModel;
	  }
	| {
			type: 'toolApprovalRequested';
			conversationId?: string;
			switchGeneration?: number;
			messageId: string;
			request: ToolApprovalViewModel;
	  }
	| {
			type: 'agentQuestionRequested';
			conversationId?: string;
			switchGeneration?: number;
			messageId: string;
			request: AgentQuestionViewModel;
	  }
	| {
			type: 'localCommandFeedback';
			conversationId?: string;
			level: 'info' | 'warning' | 'error';
			text: string;
	  };

export const DEFAULT_PROMPT_INPUT_CONFIG: PromptInputConfig = {
	placeholder: UI_TEXT.DEFAULT_PLACEHOLDER,
	contextDisplayMode: 'chips',
	headerHint: {
		text: UI_TEXT.HEADER_HINT_TEXT,
		shortcut: UI_TEXT.HEADER_HINT_SHORTCUT,
		showStatusDot: true,
	},
	topOptions: [
		{
			id: 'add',
			label: 'Add',
			icon: 'plus',
			variant: 'dashed',
			tooltip: 'Attach workspace files, folders, or selections',
			enabled: true,
		},
		{
			id: 'agent',
			label: 'Agent',
			icon: 'code',
			variant: 'dropdown',
			tooltip: 'Select agent harness',
			choices: ['Agent'],
			value: 'Agent',
			enabled: true,
		},
		{
			id: 'default',
			label: 'Default',
			icon: 'shield',
			variant: 'dropdown',
			tooltip: 'Select execution mode',
			choices: ['Default'],
			value: 'Default',
			enabled: true,
		},
	],
	footerLeftOptions: [
		{
			id: 'efficiency',
			label: 'Model',
			icon: 'bolt',
			variant: 'dropdown',
			tooltip: 'Select model',
			choices: ['Default'],
			value: 'Default',
			enabled: true,
		},
		{
			id: 'effort',
			label: 'Effort',
			icon: 'gauge',
			variant: 'dropdown',
			tooltip: 'Select reasoning effort',
			choices: ['Default'],
			value: 'Default',
			enabled: true,
		},
		{
			id: 'settings',
			icon: 'sliders',
			variant: 'icon',
			tooltip: 'Composer settings',
			enabled: false,
		},
	],
	footerRightActions: [
		{
			id: 'image',
			icon: 'image',
			variant: 'icon',
			tooltip: UI_TEXT.ATTACH_IMAGE_TOOLTIP,
			enabled: true,
		},
		{
			id: 'mic',
			icon: 'mic',
			variant: 'icon',
			tooltip: 'Voice input',
			value: false,
			enabled: true,
		},
	],
};
