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
};

export type TopBarExtensionToWebviewMessage =
	| { type: 'updateTopBarConfig'; config: TopBarConfig }
	| { type: 'setTopBarActiveItem'; actionId: string };

export const DEFAULT_TOP_BAR_CONFIG: TopBarConfig = {
	title: 'HarnessKit',
	items: [
		{
			id: 'new-chat',
			variant: 'action',
			icon: 'plus',
			tooltip: 'New chat',
			enabled: true,
		},
		{
			id: 'divider-primary',
			variant: 'divider',
			enabled: true,
		},
		{
			id: 'chat',
			variant: 'tab',
			icon: 'chat',
			tooltip: 'Chat',
			active: true,
			enabled: true,
		},
		{
			id: 'history',
			variant: 'tab',
			icon: 'history',
			tooltip: 'History',
			active: false,
			enabled: true,
		},
		{
			id: 'bookmarks',
			variant: 'tab',
			icon: 'bookmark',
			tooltip: 'Bookmarks',
			active: false,
			enabled: true,
		},
		{
			id: 'cloud',
			variant: 'tab',
			icon: 'cloud',
			tooltip: 'Cloud',
			active: false,
			enabled: true,
		},
		{
			id: 'more',
			variant: 'action',
			icon: 'more',
			tooltip: 'More actions',
			enabled: true,
		},
	],
};
