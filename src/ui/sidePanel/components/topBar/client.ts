import { SIDE_PANEL } from '../../../../constants';
import type {
	TopBarConfig,
	TopBarExtensionToWebviewMessage,
	TopBarItem,
	TopBarWebviewToExtensionMessage,
} from './config';

interface VsCodeWebviewApi<TMessage = unknown> {
	postMessage(message: TMessage): void;
}

interface TopBarBootstrapData {
	config?: TopBarConfig;
	icons?: Record<string, string>;
}

declare function acquireVsCodeApi<TMessage = unknown>(): VsCodeWebviewApi<TMessage>;

declare global {
	interface Window {
		__hkVsCodeApi?: VsCodeWebviewApi<unknown>;
		__hkTopBarBootstrap?: TopBarBootstrapData;
	}
}

(function () {
	const vscode = (window.__hkVsCodeApi ||
		(window.__hkVsCodeApi = acquireVsCodeApi())) as VsCodeWebviewApi<TopBarWebviewToExtensionMessage>;
	const bootstrap = window.__hkTopBarBootstrap ?? {};
	const titleEl = document.getElementById('hk-topbar-title');
	const actionsEl = document.getElementById('hk-topbar-actions');

	let currentTopBarConfig: TopBarConfig = bootstrap.config ?? {
		title: SIDE_PANEL.TITLE,
		items: [],
	};
	const topBarIcons: Record<string, string> = bootstrap.icons ?? {};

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
	}

	/** Marks the matching tab button active, clears sibling tabs, and notifies view listeners. */
	function setActiveTab(actionId: string): void {
		if (!actionsEl) {
			return;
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
			new CustomEvent<{ actionId: string }>('hk-topbar-tab-change', {
				detail: { actionId },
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

		let active: boolean | undefined;
		if (item.variant === 'tab') {
			setActiveTab(actionId);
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
		});
	}

	if (actionsEl) {
		actionsEl.addEventListener('click', handleTopBarClick);
	}

	window.addEventListener('message', (event: MessageEvent<TopBarExtensionToWebviewMessage>) => {
		const data = event.data;
		if (!data || typeof data.type !== 'string') {
			return;
		}
		if (data.type === 'updateTopBarConfig' && data.config) {
			renderTopBar(data.config);
		} else if (data.type === 'setTopBarActiveItem' && typeof data.actionId === 'string') {
			setActiveTab(data.actionId);
		}
	});
})();
