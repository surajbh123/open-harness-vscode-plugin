import type { ConversationSearchHit } from '../../../../../stateStore/conversationSearchTypes';
import type {
	BackgroundConversationSummary,
	ConversationHistoryConfig,
	ConversationSummaryView,
} from '../config';

/** Time-bucketed section rendered inside the Conversation History list. */
export interface ConversationHistoryGroup {
	readonly id: 'pinned' | 'today' | 'yesterday' | 'week' | 'older';
	readonly label: string;
	readonly items: ConversationSummaryView[];
}

/** Pending soft-delete Undo toast state. */
export interface UndoToastState {
	conversationId: string;
	title: string;
	expiresAt: number;
}

/** Client-side state for the Conversation History webview component. */
export interface ConversationHistoryState {
	config: ConversationHistoryConfig;
	isVisible: boolean;
	pinnedOnly: boolean;
	activeConversationId: string | undefined;
	conversations: ConversationSummaryView[];
	background: BackgroundConversationSummary;
	confirmDeleteId: string | null;
	undoToast: UndoToastState | null;
	searchQuery: string;
	searchRequestId: number;
	searchHits: ConversationSearchHit[];
	searchTotalMatches: number;
	isSearchActive: boolean;
	renamingConversationId: string | null;
	inlineRenameError: string | null;
}

/** Creates an initialized {@link ConversationHistoryState}. */
export function createConversationHistoryState(
	config: ConversationHistoryConfig,
	pinnedOnly = false
): ConversationHistoryState {
	return {
		config,
		isVisible: false,
		pinnedOnly,
		activeConversationId: undefined,
		conversations: [],
		background: {
			streamingCount: 0,
			attentionCount: 0,
			unreadCount: 0,
			attentionThreads: [],
		},
		confirmDeleteId: null,
		undoToast: null,
		searchQuery: '',
		searchRequestId: 0,
		searchHits: [],
		searchTotalMatches: 0,
		isSearchActive: false,
		renamingConversationId: null,
		inlineRenameError: null,
	};
}

/** Formats a compact relative timestamp (`Just now`, `2m`, `3h`, `Yesterday`, `May 12`). */
export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
	const diffMs = Math.max(0, nowMs - timestampMs);
	const diffSec = Math.floor(diffMs / 1000);
	if (diffSec < 45) {
		return 'Just now';
	}
	const diffMin = Math.floor(diffSec / 60);
	if (diffMin < 60) {
		return `${diffMin}m`;
	}
	const diffHours = Math.floor(diffMin / 60);
	if (diffHours < 24) {
		return `${diffHours}h`;
	}

	const now = new Date(nowMs);
	const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
	const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
	if (timestampMs >= startOfYesterday) {
		return 'Yesterday';
	}

	const date = new Date(timestampMs);
	const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	return `${months[date.getMonth()]} ${date.getDate()}`;
}

/** Groups visible conversations into Pinned + Today / Yesterday / Previous 7 Days / Older buckets. */
export function groupConversations(
	conversations: readonly ConversationSummaryView[],
	pinnedOnly: boolean,
	nowMs = Date.now()
): ConversationHistoryGroup[] {
	const filtered = pinnedOnly
		? conversations.filter((conv) => conv.pinned)
		: [...conversations];

	const pinned: ConversationSummaryView[] = [];
	const today: ConversationSummaryView[] = [];
	const yesterday: ConversationSummaryView[] = [];
	const week: ConversationSummaryView[] = [];
	const older: ConversationSummaryView[] = [];

	const now = new Date(nowMs);
	const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
	const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
	const startOfWeek = startOfToday - 7 * 24 * 60 * 60 * 1000;

	for (const conv of filtered) {
		if (conv.pinned) {
			pinned.push(conv);
		} else if (conv.updatedAt >= startOfToday) {
			today.push(conv);
		} else if (conv.updatedAt >= startOfYesterday) {
			yesterday.push(conv);
		} else if (conv.updatedAt >= startOfWeek) {
			week.push(conv);
		} else {
			older.push(conv);
		}
	}

	const groups: ConversationHistoryGroup[] = [];
	if (pinned.length > 0) {
		groups.push({ id: 'pinned', label: 'Pinned', items: pinned });
	}
	if (today.length > 0) {
		groups.push({ id: 'today', label: 'Today', items: today });
	}
	if (yesterday.length > 0) {
		groups.push({ id: 'yesterday', label: 'Yesterday', items: yesterday });
	}
	if (week.length > 0) {
		groups.push({ id: 'week', label: 'Previous 7 Days', items: week });
	}
	if (older.length > 0) {
		groups.push({ id: 'older', label: 'Older', items: older });
	}
	return groups;
}
