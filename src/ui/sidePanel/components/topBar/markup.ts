import { DEFAULT_TOP_BAR_CONFIG, TopBarConfig, TopBarItem } from './config';
import { getTopBarIconSvg } from './icons';

/** Escapes HTML special characters for safe attribute and text interpolation. */
function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/** Renders a single injected top bar item (action, tab, toggle, or divider) from its config. */
function renderTopBarItemMarkup(item: TopBarItem): string {
	if (item.enabled === false) {
		return '';
	}

	const id = escapeHtml(item.id);
	if (item.variant === 'divider') {
		return `<span class="hk-topbar-divider" data-topbar-divider="${id}" role="separator" aria-orientation="vertical"></span>`;
	}

	const tooltip = escapeHtml(item.tooltip ?? item.label ?? item.id);
	const isActive = item.active === true;
	const iconHtml = getTopBarIconSvg(item.icon);
	const pressedAttr =
		item.variant === 'tab' || item.variant === 'toggle'
			? ` aria-pressed="${isActive ? 'true' : 'false'}"`
			: '';

	return `<button type="button" class="hk-topbar-btn${isActive ? ' is-active' : ''}" data-topbar-id="${id}" data-variant="${item.variant}" title="${tooltip}" aria-label="${tooltip}"${pressedAttr}>${iconHtml}</button>`;
}

/**
 * Builds the HTML markup for the side panel top bar (`<header class="hk-topbar">`) using
 * the supplied {@link TopBarConfig}. Defaults to {@link DEFAULT_TOP_BAR_CONFIG} so top bar
 * controls remain declarative and easy to inject, reorder, or remove.
 *
 * @example
 * const html = getTopBarMarkup(DEFAULT_TOP_BAR_CONFIG);
 */
export function getTopBarMarkup(config: TopBarConfig = DEFAULT_TOP_BAR_CONFIG): string {
	const itemsHtml = config.items.map(renderTopBarItemMarkup).join('');

	return `
	<header id="hk-topbar" class="hk-topbar">
		<h1 id="hk-topbar-title" class="hk-topbar-title">${escapeHtml(config.title)}</h1>
		<nav id="hk-topbar-actions" class="hk-topbar-actions" aria-label="Side panel actions">${itemsHtml}</nav>
	</header>`;
}
