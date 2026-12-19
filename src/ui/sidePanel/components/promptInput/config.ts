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

/** Full harness state snapshot pushed to the webview via `syncHarnessState`. */
export interface HarnessStateSnapshot {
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
			text: string;
			inlineMentions?: InlineMentionSpan[];
			selectedOptions?: Record<string, PromptOptionValue>;
	  }
	| {
			type: 'optionAction';
			optionId: string;
			value?: PromptOptionValue;
	  }
	| {
			type: 'removeChatSelection';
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
			item: ContextAttachmentCandidate;
			insertInline?: boolean;
			pendingMentionId?: string;
	  }
	| {
			type: 'attachDroppedUris';
			uris: string[];
	  }
	| {
			type: 'openAddContextPicker';
	  }
	| {
			type: 'removeContextItem';
			itemId: string;
	  }
	| {
			type: 'clearContextItems';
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
			harnessId: string;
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
			key: 'model' | 'mode' | 'effort' | string;
			value: string | boolean;
	  }
	| {
			type: 'cancelActiveTurn';
			turnId?: string;
	  }
	| {
			type: 'triggerHarnessLogin';
			harnessId: string;
			authMethodId?: string;
	  }
	| {
			type: 'resolveToolApproval';
			requestId: string;
			decision: 'allow_once' | 'allow_session' | 'deny' | 'cancel_turn';
			feedback?: string;
			updatedInput?: Record<string, unknown>;
	  }
	| {
			type: 'resolveAgentQuestion';
			requestId: string;
			answers: Record<string, string[]>;
	  }
	| {
			type: 'openDiffPreview';
			toolCallId: string;
	  }
	| {
			type: 'attachImageData';
			displayName: string;
			mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
			base64Data: string;
			width?: number;
			height?: number;
	  }
	| {
			type: 'runArenaCompare';
			leftHarnessId: string;
			rightHarnessId: string;
			text: string;
	  }
	| {
			type: 'downloadHarnessResponse';
			messageId: string;
			fallbackText?: string;
			harnessId?: string;
	  }
	| {
			type: 'openHarnessResponseInEditor';
			messageId: string;
			fallbackText?: string;
			harnessId?: string;
	  };

export type ExtensionToWebviewMessage =
	| { type: 'syncMessages'; messages: readonly UserMessage[] }
	| { type: 'messageAdded'; message: UserMessage }
	| { type: 'updateConfig'; config: PromptInputConfig }
	| { type: 'syncChatSelections'; selections: readonly SelectedLineChunk[] }
	| { type: 'syncAttachedContext'; items: readonly ContextReference[] }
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
			item: ContextReference;
			insertInline?: boolean;
			pendingMentionId?: string;
	  }
	| ({ type: 'syncHarnessState' } & HarnessStateSnapshot)
	| {
			type: 'turnStarted';
			messageId: string;
			turnId: string;
			harnessId: string;
			message?: UserMessage;
	  }
	| {
			type: 'assistantTextDelta';
			messageId: string;
			delta: string;
	  }
	| {
			type: 'assistantThoughtDelta';
			messageId: string;
			delta: string;
	  }
	| {
			type: 'turnUsageUpdated';
			messageId?: string;
			usage: TurnUsageSnapshot;
	  }
	| {
			type: 'turnCompleted';
			messageId: string;
			turnId: string;
			status: 'completed' | 'cancelled' | 'error';
			finalMessage?: UserMessage;
			errorMessage?: string;
	  }
	| {
			type: 'turnPlanUpdated';
			messageId: string;
			steps: Array<{ title: string; status: string }>;
	  }
	| {
			type: 'toolCallUpdated';
			messageId: string;
			toolCall: ToolCallViewModel;
	  }
	| {
			type: 'toolApprovalRequested';
			messageId: string;
			request: ToolApprovalViewModel;
	  }
	| {
			type: 'agentQuestionRequested';
			messageId: string;
			request: AgentQuestionViewModel;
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
			enabled: true,
		},
	],
	footerRightActions: [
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
