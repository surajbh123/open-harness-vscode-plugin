import { SIDE_PANEL, TOP_BAR_ITEM_IDS, TOP_BAR_LABELS } from '../../../../constants';
import type { BookmarksViewMode } from '../bookmarks/config';

export type TopBarItemVariant = 'action' | 'tab' | 'toggle' | 'divider';

export interface TopBarItem {
	id: string;
	variant: TopBarItemVariant;
	icon?: string;
	label?: string;
	tooltip?: string;
	active?: boolean;
	enabled?: boolean;
}

export interface TopBarConfig {
	title: string;
	items: TopBarItem[];
}

export type TopBarWebviewToExtensionMessage = {
	type: 'topBarAction';
	actionId: string;
	active?: boolean;
	bookmarksMode?: BookmarksViewMode;
};

export interface TopBarConversationMeta {
	activeConversationId?: string;
	activeTitle: string;
	isActiveStreaming: boolean;
	backgroundStreamingCount: number;
	backgroundAttentionCount: number;
	backgroundUnreadCount: number;
}

export type TopBarExtensionToWebviewMessage =
	| { type: 'updateTopBarConfig'; config: TopBarConfig }
	| { type: 'setTopBarActiveItem'; actionId: string; bookmarksMode?: BookmarksViewMode }
	| { type: 'updateTopBarConversationMeta'; meta: TopBarConversationMeta };

export const DEFAULT_TOP_BAR_CONFIG: TopBarConfig = {
	title: SIDE_PANEL.TITLE,
	items: [
		{
			id: TOP_BAR_ITEM_IDS.NEW_CHAT,
			variant: 'action',
			icon: 'plus',
			tooltip: TOP_BAR_LABELS.NEW_CHAT,
			enabled: true,
		},
		{
			id: TOP_BAR_ITEM_IDS.DIVIDER_PRIMARY,
			variant: 'divider',
			enabled: true,
		},
		{
			id: TOP_BAR_ITEM_IDS.CHAT,
			variant: 'tab',
			icon: 'chat',
			tooltip: TOP_BAR_LABELS.CHAT,
			active: true,
			enabled: true,
		},
		{
			id: TOP_BAR_ITEM_IDS.HISTORY,
			variant: 'tab',
			icon: 'history',
			tooltip: TOP_BAR_LABELS.HISTORY,
			active: false,
			enabled: true,
		},
		{
			id: TOP_BAR_ITEM_IDS.BOOKMARKS,
			variant: 'tab',
			icon: 'bookmark',
			tooltip: TOP_BAR_LABELS.BOOKMARKS,
			active: false,
			enabled: true,
		},
		{
			id: TOP_BAR_ITEM_IDS.CLOUD,
			variant: 'tab',
			icon: 'cloud',
			tooltip: TOP_BAR_LABELS.CLOUD,
			active: false,
			enabled: true,
		},
		{
			id: TOP_BAR_ITEM_IDS.MORE,
			variant: 'action',
			icon: 'more',
			tooltip: TOP_BAR_LABELS.MORE,
			enabled: true,
		},
	],
};
