import { SIDE_PANEL, TOP_BAR_ITEM_IDS } from '../../../../constants';
import type { BookmarksViewMode } from '../bookmarks/config';
import { getVsCodeApi } from '../shared/client/vscodeApi';
import type {
	TopBarConfig,
	TopBarConversationMeta,
	TopBarExtensionToWebviewMessage,
	TopBarItem,
	TopBarWebviewToExtensionMessage,
} from './config';

interface TopBarBootstrapData {
	config?: TopBarConfig;
	icons?: Record<string, string>;
}

declare global {
	interface Window {
		__hkTopBarBootstrap?: TopBarBootstrapData;
	}
}

(function () {
	const vscode = getVsCodeApi<TopBarWebviewToExtensionMessage>();
	const bootstrap = window.__hkTopBarBootstrap ?? {};
	const titleEl = document.getElementById('hk-topbar-title');
	const actionsEl = document.getElementById('hk-topbar-actions');

	let currentTopBarConfig: TopBarConfig = bootstrap.config ?? {
		title: SIDE_PANEL.TITLE,
		items: [],
	};
	const topBarIcons: Record<string, string> = bootstrap.icons ?? {};
	let bookmarksViewMode: BookmarksViewMode = 'hidden';
	let activeTabId: string =
		currentTopBarConfig.items.find((item) => item.variant === 'tab' && item.active)?.id ??
		TOP_BAR_ITEM_IDS.CHAT;
	let lastConversationMeta: TopBarConversationMeta | undefined;
	let bookmarksClickTimer: ReturnType<typeof setTimeout> | undefined;
	const BOOKMARKS_CLICK_DELAY_MS = 220;

	/** Cancels any pending single-click close timer for the Bookmarks button. */
	function clearBookmarksClickTimer(): void {
		if (bookmarksClickTimer !== undefined) {
			clearTimeout(bookmarksClickTimer);
			bookmarksClickTimer = undefined;
		}
	}

	/** Resolves an icon key or raw SVG string into SVG markup for a top bar button. */
	function resolveIconMarkup(icon?: string): string {
		if (!icon || typeof icon !== 'string') {
			return '';
		}
		const trimmed = icon.trim();
		if (trimmed.startsWith('<svg')) {
			return trimmed;
		}
		return topBarIcons[trimmed] ?? '';
	}

	/** Finds a top bar item in the active configuration by its ID. */
	function findTopBarItem(actionId: string): TopBarItem | undefined {
		return (currentTopBarConfig.items ?? []).find((item) => item.id === actionId);
	}

	/** Builds a DOM node (vertical divider or interactive button) for a top bar item. */
	function buildTopBarNode(item: TopBarItem): HTMLElement {
		if (item.variant === 'divider') {
			const divider = document.createElement('span');
			divider.className = 'hk-topbar-divider';
			divider.dataset.topbarDivider = item.id;
			divider.setAttribute('role', 'separator');
			divider.setAttribute('aria-orientation', 'vertical');
			return divider;
		}

		const btn = document.createElement('button');
		btn.type = 'button';
		btn.dataset.topbarId = item.id;
		btn.dataset.variant = item.variant;
		const tooltip = item.tooltip || item.label || item.id;
		btn.title = tooltip;
		btn.setAttribute('aria-label', tooltip);
		const isActive = item.active === true;
		btn.className = 'hk-topbar-btn' + (isActive ? ' is-active' : '');
		if (item.variant === 'tab' || item.variant === 'toggle') {
			btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
		}
		btn.innerHTML = resolveIconMarkup(item.icon);
		return btn;
	}

	/** Re-renders the top bar title and action buttons from a new configuration. */
	function renderTopBar(config: TopBarConfig): void {
		currentTopBarConfig = config;
		if (titleEl) {
			titleEl.textContent = config.title || SIDE_PANEL.TITLE;
		}
		if (!actionsEl) {
			return;
		}
		actionsEl.replaceChildren();
		for (const item of config.items ?? []) {
			if (item.enabled === false) {
				continue;
			}
			actionsEl.appendChild(buildTopBarNode(item));
		}
		if (lastConversationMeta) {
			applyHistoryBadge(lastConversationMeta);
		}
	}

	/** Renders or clears the background activity badge on the History icon button. */
	function applyHistoryBadge(meta: TopBarConversationMeta): void {
		lastConversationMeta = meta;
		if (!actionsEl) {
			return;
		}
		const historyBtn = actionsEl.querySelector<HTMLButtonElement>(
			`button[data-topbar-id="${TOP_BAR_ITEM_IDS.HISTORY}"]`
		);
		if (!historyBtn) {
			return;
		}
		historyBtn.querySelectorAll('.hk-topbar-badge, .hk-topbar-dot').forEach((el) => el.remove());

		if (meta.backgroundAttentionCount > 0) {
			const badge = document.createElement('span');
			badge.className = 'hk-topbar-badge';
			badge.textContent =
				meta.backgroundAttentionCount > 9 ? '9+' : String(meta.backgroundAttentionCount);
			historyBtn.appendChild(badge);
			const n = meta.backgroundAttentionCount;
			const label = `History — ${n} conversation${n === 1 ? '' : 's'} awaiting approval`;
			historyBtn.title = label;
			historyBtn.setAttribute('aria-label', label);
		} else if (meta.backgroundStreamingCount > 0) {
			const dot = document.createElement('span');
			dot.className = 'hk-topbar-dot hk-topbar-dot--streaming';
			historyBtn.appendChild(dot);
			const n = meta.backgroundStreamingCount;
			const label = `History — ${n} conversation${n === 1 ? '' : 's'} generating in background`;
			historyBtn.title = label;
			historyBtn.setAttribute('aria-label', label);
		} else if (meta.backgroundUnreadCount > 0) {
			const dot = document.createElement('span');
			dot.className = 'hk-topbar-dot hk-topbar-dot--unread';
			historyBtn.appendChild(dot);
			const n = meta.backgroundUnreadCount;
			const label = `History — ${n} finished conversation${n === 1 ? '' : 's'}`;
			historyBtn.title = label;
			historyBtn.setAttribute('aria-label', label);
		} else {
			const defaultItem = findTopBarItem(TOP_BAR_ITEM_IDS.HISTORY);
			const fallbackLabel = defaultItem?.tooltip || 'History';
			historyBtn.title = fallbackLabel;
			historyBtn.setAttribute('aria-label', fallbackLabel);
		}
	}

	/** Marks the matching tab button active, clears sibling tabs, and notifies view listeners. */
	function setActiveTab(actionId: string, nextBookmarksMode?: BookmarksViewMode): void {
		if (!actionsEl) {
			return;
		}
		activeTabId = actionId;
		if (actionId === TOP_BAR_ITEM_IDS.BOOKMARKS) {
			bookmarksViewMode = nextBookmarksMode ?? 'split';
		} else {
			bookmarksViewMode = 'hidden';
		}
		for (const item of currentTopBarConfig.items ?? []) {
			if (item.variant === 'tab') {
				item.active = item.id === actionId;
			}
		}
		const tabButtons = actionsEl.querySelectorAll<HTMLButtonElement>('button[data-variant="tab"]');
		tabButtons.forEach((btn) => {
			const isSelected = btn.dataset.topbarId === actionId;
			btn.classList.toggle('is-active', isSelected);
			btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
		});
		window.dispatchEvent(
			new CustomEvent<{ actionId: string; bookmarksMode: BookmarksViewMode }>('hk-topbar-tab-change', {
				detail: { actionId, bookmarksMode: bookmarksViewMode },
			})
		);
	}

	/** Handles delegated clicks on top bar action buttons and notifies the extension host. */
	function handleTopBarClick(event: MouseEvent): void {
		const target = event.target;
		if (!(target instanceof Element)) {
			return;
		}
		const button = target.closest<HTMLButtonElement>('button[data-topbar-id]');
		if (!button || !button.dataset.topbarId) {
			return;
		}
		const actionId = button.dataset.topbarId;
		const item = findTopBarItem(actionId);
		if (!item) {
			return;
		}

		if (actionId === TOP_BAR_ITEM_IDS.BOOKMARKS) {
			if (event.detail >= 2) {
				return;
			}
			if (bookmarksViewMode === 'hidden') {
				clearBookmarksClickTimer();
				setActiveTab(TOP_BAR_ITEM_IDS.BOOKMARKS, 'split');
				vscode.postMessage({
					type: 'topBarAction',
					actionId: TOP_BAR_ITEM_IDS.BOOKMARKS,
					active: true,
					bookmarksMode: 'split',
				});
			} else {
				clearBookmarksClickTimer();
				bookmarksClickTimer = setTimeout(() => {
					bookmarksClickTimer = undefined;
					setActiveTab(TOP_BAR_ITEM_IDS.CHAT, 'hidden');
					vscode.postMessage({
						type: 'topBarAction',
						actionId: TOP_BAR_ITEM_IDS.CHAT,
						active: true,
						bookmarksMode: 'hidden',
					});
				}, BOOKMARKS_CLICK_DELAY_MS);
			}
			return;
		}

		clearBookmarksClickTimer();

		// Clicking History while already on History toggles back to Chat.
		if (actionId === TOP_BAR_ITEM_IDS.HISTORY && activeTabId === TOP_BAR_ITEM_IDS.HISTORY) {
			setActiveTab(TOP_BAR_ITEM_IDS.CHAT, 'hidden');
			vscode.postMessage({
				type: 'topBarAction',
				actionId: TOP_BAR_ITEM_IDS.CHAT,
				active: true,
				bookmarksMode: 'hidden',
			});
			return;
		}

		let active: boolean | undefined;
		if (item.variant === 'tab') {
			setActiveTab(actionId, 'hidden');
			active = true;
		} else if (item.variant === 'toggle') {
			active = !(item.active === true);
			item.active = active;
			button.classList.toggle('is-active', active);
			button.setAttribute('aria-pressed', active ? 'true' : 'false');
		}

		vscode.postMessage({
			type: 'topBarAction',
			actionId,
			active,
			bookmarksMode: bookmarksViewMode,
		});
	}

	/** Opens Bookmarks in full-window mode when the user double-clicks the Bookmarks top bar button. */
	function handleTopBarDoubleClick(event: MouseEvent): void {
		const target = event.target;
		if (!(target instanceof Element)) {
			return;
		}
		const button = target.closest<HTMLButtonElement>('button[data-topbar-id]');
		if (!button || button.dataset.topbarId !== TOP_BAR_ITEM_IDS.BOOKMARKS) {
			return;
		}
		clearBookmarksClickTimer();
		setActiveTab(TOP_BAR_ITEM_IDS.BOOKMARKS, 'full');
		vscode.postMessage({
			type: 'topBarAction',
			actionId: TOP_BAR_ITEM_IDS.BOOKMARKS,
			active: true,
			bookmarksMode: 'full',
		});
	}

	if (actionsEl) {
		actionsEl.addEventListener('click', handleTopBarClick);
		actionsEl.addEventListener('dblclick', handleTopBarDoubleClick);
	}

	window.addEventListener('hk-bookmarks-mode-request', (event: Event) => {
		const customEvent = event as CustomEvent<{ mode?: BookmarksViewMode }>;
		const requestedMode = customEvent.detail?.mode;
		if (!requestedMode) {
			return;
		}
		clearBookmarksClickTimer();
		if (requestedMode === 'hidden') {
			setActiveTab(TOP_BAR_ITEM_IDS.CHAT, 'hidden');
			vscode.postMessage({
				type: 'topBarAction',
				actionId: TOP_BAR_ITEM_IDS.CHAT,
				active: true,
				bookmarksMode: 'hidden',
			});
		} else {
			setActiveTab(TOP_BAR_ITEM_IDS.BOOKMARKS, requestedMode);
			vscode.postMessage({
				type: 'topBarAction',
				actionId: TOP_BAR_ITEM_IDS.BOOKMARKS,
				active: true,
				bookmarksMode: requestedMode,
			});
		}
	});

	window.addEventListener('hk-open-history-request', () => {
		clearBookmarksClickTimer();
		setActiveTab(TOP_BAR_ITEM_IDS.HISTORY, 'hidden');
		vscode.postMessage({
			type: 'topBarAction',
			actionId: TOP_BAR_ITEM_IDS.HISTORY,
			active: true,
			bookmarksMode: 'hidden',
		});
	});

	window.addEventListener('hk-close-history-request', () => {
		clearBookmarksClickTimer();
		setActiveTab(TOP_BAR_ITEM_IDS.CHAT, 'hidden');
		vscode.postMessage({
			type: 'topBarAction',
			actionId: TOP_BAR_ITEM_IDS.CHAT,
			active: true,
			bookmarksMode: 'hidden',
		});
	});

	window.addEventListener('message', (event: MessageEvent<TopBarExtensionToWebviewMessage>) => {
		const data = event.data;
		if (!data || typeof data.type !== 'string') {
			return;
		}
		if (data.type === 'updateTopBarConfig' && data.config) {
			renderTopBar(data.config);
		} else if (data.type === 'setTopBarActiveItem' && typeof data.actionId === 'string') {
			clearBookmarksClickTimer();
			setActiveTab(data.actionId, data.bookmarksMode);
		} else if (data.type === 'updateTopBarConversationMeta' && data.meta) {
			applyHistoryBadge(data.meta);
			window.dispatchEvent(
				new CustomEvent<TopBarConversationMeta>('hk-conversation-meta-update', {
					detail: data.meta,
				})
			);
		}
	});
})();
