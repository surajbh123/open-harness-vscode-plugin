import { UI_TEXT } from '../../../../constants';
import { DEFAULT_PROMPT_INPUT_CONFIG, PromptInputConfig, PromptOptionItem } from './config';
import { getPromptInputIconSvg } from './icons';

/** Escapes HTML special characters for safe attribute and text interpolation. */
function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/** Renders a single customizable option button from its declarative configuration. */
function renderOptionMarkup(item: PromptOptionItem): string {
	if (item.enabled === false) {
		return '';
	}

	const id = escapeHtml(item.id);
	const tooltip = escapeHtml(item.tooltip ?? item.label ?? item.id);
	const isActive = item.value === true;
	const displayLabel =
		item.variant === 'dropdown' && typeof item.value === 'string'
			? item.value
			: (item.label ?? '');
	const iconHtml = getPromptInputIconSvg(item.icon);

	if (item.variant === 'icon') {
		return `<button type="button" class="hk-icon-btn${isActive ? ' is-active' : ''}" data-option-id="${id}" data-variant="icon" title="${tooltip}" aria-label="${tooltip}">${iconHtml}</button>`;
	}

	if (item.variant === 'dropdown') {
		const chevronHtml = getPromptInputIconSvg('chevron');
		return `<button type="button" class="hk-dropdown-btn" data-option-id="${id}" data-variant="dropdown" title="${tooltip}" aria-label="${tooltip}">${iconHtml}<span class="hk-option-label">${escapeHtml(displayLabel)}</span>${chevronHtml}</button>`;
	}

	const variantClass = item.variant === 'dashed' ? 'hk-pill hk-pill-dashed' : 'hk-pill';
	const activeClass = item.variant === 'pill' && isActive ? ' is-active' : '';
	return `<button type="button" class="${variantClass}${activeClass}" data-option-id="${id}" data-variant="${item.variant}" title="${tooltip}" aria-label="${tooltip}">${iconHtml}<span class="hk-option-label">${escapeHtml(displayLabel)}</span></button>`;
}

/**
 * Builds the HTML markup for the scrollable message list and bottom-pinned prompt composer
 * using the supplied {@link PromptInputConfig}. Defaults to {@link DEFAULT_PROMPT_INPUT_CONFIG}
 * so all toolbar options remain declarative and easy to customize.
 *
 * @example
 * const html = getPromptInputMarkup(DEFAULT_PROMPT_INPUT_CONFIG);
 */
export function getPromptInputMarkup(
	config: PromptInputConfig = DEFAULT_PROMPT_INPUT_CONFIG
): string {
	const topOptionsHtml = config.topOptions.map(renderOptionMarkup).join('');
	const footerLeftHtml = config.footerLeftOptions.map(renderOptionMarkup).join('');
	const footerRightHtml = config.footerRightActions.map(renderOptionMarkup).join('');
	const hint = config.headerHint;
	const hintHiddenClass = hint ? '' : ' is-hidden';
	const statusDotHtml = hint?.showStatusDot ? '<span class="hk-status-dot"></span>' : '';
	const hintText = hint ? escapeHtml(hint.text) : '';
	const shortcutText = hint?.shortcut ? escapeHtml(hint.shortcut) : '';

	return `
	<div id="chat-view" class="hk-panel-view">
		<main id="message-list" class="hk-messages" aria-live="polite">
			<div id="empty-state" class="hk-empty-state">${escapeHtml(UI_TEXT.EMPTY_MESSAGES)}</div>
		</main>
		<section class="hk-composer-wrapper">
			<div class="hk-composer-outer">
				<div id="hint-bar" class="hk-hint-bar${hintHiddenClass}">
					<div class="hk-hint-left">
						${statusDotHtml}
						<span id="hint-text" class="hk-hint-text">${hintText}</span>
					</div>
					<span id="hint-shortcut" class="hk-shortcut">${shortcutText}</span>
				</div>
				<form id="prompt-form" class="hk-composer-card">
					<div id="chat-selection-chips" class="hk-selection-chips" aria-label="Attached selections"></div>
					<div id="top-options" class="hk-top-options">${topOptionsHtml}</div>
					<textarea
						id="prompt-input"
						class="hk-textarea"
						rows="2"
						placeholder="${escapeHtml(config.placeholder)}"
						aria-label="Prompt input"
					></textarea>
					<div class="hk-footer-row">
						<div id="footer-left-options" class="hk-footer-left">${footerLeftHtml}</div>
						<div class="hk-footer-right">
							<div id="footer-right-actions" class="hk-footer-right">${footerRightHtml}</div>
							<button type="submit" id="send-button" class="hk-send-btn" title="${escapeHtml(UI_TEXT.SEND_MESSAGE_TOOLTIP)}" aria-label="${escapeHtml(UI_TEXT.SEND_MESSAGE_TOOLTIP)}" disabled>
								${getPromptInputIconSvg('arrow-up')}
							</button>
						</div>
					</div>
				</form>
			</div>
		</section>
	</div>
	<section id="bookmarks-view" class="hk-panel-view hk-bookmarks-view is-hidden" aria-label="${escapeHtml(UI_TEXT.BOOKMARKS_TITLE)}">
		<div class="hk-bookmarks-header">
			<div class="hk-bookmarks-title-group">
				<span class="hk-bookmarks-title">${escapeHtml(UI_TEXT.BOOKMARKS_TITLE)}</span>
				<span id="bookmarks-count" class="hk-bookmarks-count">0</span>
			</div>
			<button type="button" id="clear-bookmarks-btn" class="hk-bookmarks-clear is-hidden" title="${escapeHtml(UI_TEXT.BOOKMARKS_CLEAR_ALL_TOOLTIP)}">${escapeHtml(UI_TEXT.BOOKMARKS_CLEAR_ALL)}</button>
		</div>
		<div id="bookmarks-list" class="hk-bookmarks-list" aria-live="polite">
			<div id="bookmarks-empty-state" class="hk-empty-state">${escapeHtml(UI_TEXT.BOOKMARKS_EMPTY)}</div>
		</div>
	</section>`;
}
