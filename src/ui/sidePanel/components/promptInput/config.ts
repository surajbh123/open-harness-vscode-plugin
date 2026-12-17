import { UI_TEXT } from '../../../../constants';
import type {
	ContextAttachmentCandidate,
	ContextReference,
	ContextReferenceKind,
	ContextSearchCandidate,
	ContextTrigger,
	InlineMentionSpan,
} from '../../../../stateStore/context';
import { SelectedLineChunk } from '../../../../stateStore/lineStore';
import { PromptOptionValue, UserMessage } from '../../../../stateStore/messageStore';

export type PromptOptionVariant = 'dashed' | 'pill' | 'dropdown' | 'icon';
export type ContextDisplayMode = 'both' | 'tray' | 'chips';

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
	  };

export const DEFAULT_PROMPT_INPUT_CONFIG: PromptInputConfig = {
	placeholder: UI_TEXT.DEFAULT_PLACEHOLDER,
	contextDisplayMode: 'tray',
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
			variant: 'pill',
			tooltip: 'Toggle Agent mode',
			value: true,
			enabled: true,
		},
		{
			id: 'local',
			label: 'Local',
			icon: 'monitor',
			variant: 'pill',
			tooltip: 'Toggle Local execution',
			value: true,
			enabled: true,
		},
		{
			id: 'default',
			label: 'Default',
			icon: 'shield',
			variant: 'pill',
			tooltip: 'Toggle Default policy',
			value: true,
			enabled: true,
		},
	],
	footerLeftOptions: [
		{
			id: 'efficiency',
			label: 'Efficiency',
			icon: 'bolt',
			variant: 'dropdown',
			tooltip: 'Select performance mode',
			choices: ['Efficiency', 'Balanced', 'Quality'],
			value: 'Efficiency',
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
