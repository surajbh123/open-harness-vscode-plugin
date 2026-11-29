import { DEFAULT_TOP_BAR_CONFIG, TopBarConfig } from './config';
import { TOP_BAR_ICONS } from './icons';

/** Serializes JSON safely for embedding inside an inline `<script>` tag. */
function serializeForScript(value: unknown): string {
	return JSON.stringify(value)
		.replace(/</g, '\\u003c')
		.replace(/>/g, '\\u003e')
		.replace(/&/g, '\\u0026');
}

/**
 * Generates the inline webview script that wires top bar button clicks, active tab/toggle
 * state switching, and runtime `updateTopBarConfig` / `setTopBarActiveItem` synchronization
 * from the extension host.
 *
 * @example
 * const script = getTopBarScript(DEFAULT_TOP_BAR_CONFIG);
 */
export function getTopBarScript(
	initialConfig: TopBarConfig = DEFAULT_TOP_BAR_CONFIG
): string {
	const serializedConfig = serializeForScript(initialConfig);
	const serializedIcons = serializeForScript(TOP_BAR_ICONS);

	return `
		(function () {
			const vscode = window.__hkVsCodeApi || (window.__hkVsCodeApi = acquireVsCodeApi());
			const titleEl = document.getElementById('hk-topbar-title');
			const actionsEl = document.getElementById('hk-topbar-actions');

			let currentTopBarConfig = ${serializedConfig};
			const TOP_BAR_ICONS = ${serializedIcons};

			function resolveIconMarkup(icon) {
				if (!icon || typeof icon !== 'string') {
					return '';
				}
				const trimmed = icon.trim();
				if (trimmed.startsWith('<svg')) {
					return trimmed;
				}
				return TOP_BAR_ICONS[trimmed] || '';
			}

			function findTopBarItem(actionId) {
				return (currentTopBarConfig.items || []).find((item) => item.id === actionId);
			}

			function buildTopBarNode(item) {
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

			function renderTopBar(config) {
				currentTopBarConfig = config;
				if (titleEl) {
					titleEl.textContent = config.title || 'HarnessKit';
				}
				if (!actionsEl) {
					return;
				}
				actionsEl.replaceChildren();
				for (const item of config.items || []) {
					if (item.enabled === false) {
						continue;
					}
					actionsEl.appendChild(buildTopBarNode(item));
				}
			}

			function setActiveTab(actionId) {
				if (!actionsEl) {
					return;
				}
				for (const item of currentTopBarConfig.items || []) {
					if (item.variant === 'tab') {
						item.active = item.id === actionId;
					}
				}
				const tabButtons = actionsEl.querySelectorAll('button[data-variant="tab"]');
				tabButtons.forEach((btn) => {
					const isSelected = btn.dataset.topbarId === actionId;
					btn.classList.toggle('is-active', isSelected);
					btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
				});
			}

			function handleTopBarClick(event) {
				const button = event.target.closest('button[data-topbar-id]');
				if (!button) {
					return;
				}
				const actionId = button.dataset.topbarId;
				const item = findTopBarItem(actionId);
				if (!item) {
					return;
				}

				let active;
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
					active
				});
			}

			if (actionsEl) {
				actionsEl.addEventListener('click', handleTopBarClick);
			}

			window.addEventListener('message', (event) => {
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
	`;
}
