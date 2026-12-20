import { UI_TEXT } from '../../../../constants';
import type {
	ConversationSearchFilters,
	ConversationSearchHit,
} from '../../../../stateStore/conversationSearchTypes';

/** Runtime activity status of a conversation thread, ordered by UI attention priority. */
export type ConversationActivityStatus =
	| 'idle'
	| 'connecting'
	| 'streaming'
	| 'awaiting_approval'
	| 'awaiting_question'
	| 'error';

/** Lightweight thread card view model rendered in the Conversation History list. */
export interface ConversationSummaryView {
	id: string;
	title: string;
	titleSource: 'default' | 'auto' | 'manual';
	createdAt: number;
	updatedAt: number;
	messageCount: number;
	lastMessagePreview?: string;
	harnessId?: string;
	harnessDisplayName?: string;
	modelId?: string;
	pinned: boolean;
	archived: boolean;
	isActive: boolean;
	activityStatus: ConversationActivityStatus;
	pendingApprovalCount: number;
	pendingQuestionCount: number;
	unreadCompletion: boolean;
}

/** Aggregate background counters for topBar badges and the History attention banner. */
export interface BackgroundConversationSummary {
	streamingCount: number;
	attentionCount: number;
	unreadCount: number;
	attentionThreads: Array<{
		id: string;
		title: string;
		kind: 'approval' | 'question';
	}>;
}

/** Declarative copy configuration for the Conversation History webview component. */
export interface ConversationHistoryConfig {
	title: string;
	newChatLabel: string;
	emptyText: string;
	emptyPinnedText: string;
	searchPlaceholder: string;
	searchEmptyText: string;
	searchClearLabel: string;
}

/** Default copy configuration for the Conversation History view. */
export const DEFAULT_CONVERSATION_HISTORY_CONFIG: ConversationHistoryConfig = {
	title: UI_TEXT.HISTORY_TITLE,
	newChatLabel: UI_TEXT.HISTORY_NEW_CHAT,
	emptyText: UI_TEXT.HISTORY_EMPTY,
	emptyPinnedText: UI_TEXT.HISTORY_EMPTY_PINNED,
	searchPlaceholder: UI_TEXT.HISTORY_SEARCH_PLACEHOLDER,
	searchEmptyText: UI_TEXT.HISTORY_SEARCH_EMPTY,
	searchClearLabel: UI_TEXT.HISTORY_SEARCH_CLEAR,
};

/** Webview -> Host IPC messages emitted by the Conversation History component. */
export type ConversationHistoryWebviewToExtensionMessage =
	| { type: 'listConversations'; includeArchived?: boolean }
	| {
			type: 'searchConversations';
			requestId: number;
			query: string;
			filters?: ConversationSearchFilters;
	  }
	| { type: 'createConversation'; harnessId?: string }
	| { type: 'switchConversation'; conversationId: string }
	| { type: 'deleteConversation'; conversationId: string; force?: boolean }
	| { type: 'undoDeleteConversation'; conversationId: string }
	| { type: 'togglePinConversation'; conversationId: string; pinned: boolean }
	| { type: 'renameConversation'; conversationId?: string; title: string }
	| { type: 'requestRenameConversation'; conversationId?: string };

/** Host -> Webview IPC messages consumed by the Conversation History component. */
export type ConversationHistoryExtensionToWebviewMessage =
	| {
			type: 'conversationListSync';
			conversations: readonly ConversationSummaryView[];
			activeConversationId: string | undefined;
			background: BackgroundConversationSummary;
	  }
	| {
			type: 'conversationStatusUpdate';
			conversation: ConversationSummaryView;
			background: BackgroundConversationSummary;
	  }
	| {
			type: 'conversationDeleted';
			conversationId: string;
			title: string;
			canUndo: boolean;
			undoTimeoutMs?: number;
	  }
	| {
			type: 'conversationRenamed';
			conversationId: string;
			title: string;
			titleSource: 'default' | 'auto' | 'manual';
			isActive: boolean;
	  }
	| {
			type: 'conversationSearchResults';
			requestId: number;
			query: string;
			hits: readonly ConversationSearchHit[];
			totalMatches: number;
	  }
	| {
			type: 'focusHistorySearch';
			initialQuery?: string;
	  };
