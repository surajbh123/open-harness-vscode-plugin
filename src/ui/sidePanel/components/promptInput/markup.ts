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
 * Builds the HTML markup for the scrollable message list, Attached Context tray,
 * floating `@`/`@F:`/`@@` mention picker, and bottom-pinned prompt composer using
 * the supplied {@link PromptInputConfig}.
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
	const statusDotHtml = hint?.showStatusDot
		? '<span id="hint-status-dot" class="hk-status-dot"></span>'
		: '';
	const hintText = hint ? escapeHtml(hint.text) : '';
	const shortcutText = hint?.shortcut ? escapeHtml(hint.shortcut) : '';

	return `
	<div id="chat-view" class="hk-panel-view">
		<div id="chat-thread-header" class="hk-thread-header">
			<button type="button" id="chat-thread-title-btn" class="hk-thread-header-title" title="Switch conversation">
				<span id="chat-thread-streaming-dot" class="hk-thread-header-dot is-hidden" aria-hidden="true"></span>
				<span id="chat-thread-title-text" class="hk-thread-header-title-text">New chat</span>
				<span class="hk-thread-header-chevron" aria-hidden="true">▾</span>
			</button>
			<button type="button" id="chat-thread-rename-btn" class="hk-thread-header-rename" title="Rename conversation" aria-label="Rename conversation">
				<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11.4 2.4a1.4 1.4 0 0 1 2 2L5.6 12.2 2.5 13l.8-3.1z"/></svg>
			</button>
		</div>
		<main id="message-list" class="hk-messages" aria-live="polite">
			<div id="empty-state" class="hk-empty-state">${escapeHtml(UI_TEXT.EMPTY_MESSAGES)}</div>
		</main>
		<section class="hk-composer-wrapper">
			<div id="local-command-feedback" class="hk-local-command-feedback is-hidden" role="status" aria-live="polite"></div>
			<div id="mention-picker" class="hk-mention-picker is-hidden" role="listbox" aria-label="Context suggestions"></div>
			<div id="slash-picker" class="hk-mention-picker hk-slash-picker is-hidden" role="listbox" aria-label="Slash commands"></div>
			<div id="option-dropdown" class="hk-option-dropdown is-hidden" role="listbox" aria-label="Option choices"></div>
			<div id="composer-priority-banner" class="hk-composer-banner is-hidden" role="status" aria-live="polite"></div>
			<div id="composer-drop-zone" class="hk-composer-outer">
				<div class="hk-drop-overlay" aria-hidden="true">${escapeHtml(UI_TEXT.CONTEXT_DROP_HINT)}</div>
				<div id="hint-bar" class="hk-hint-bar${hintHiddenClass}">
					<div class="hk-hint-left">
						${statusDotHtml}
						<span id="hint-text" class="hk-hint-text">${hintText}</span>
					</div>
					<div class="hk-hint-right">
						<span id="context-meter" class="hk-context-meter is-hidden" aria-label="Context window usage">
							<span class="hk-context-meter-bar"><span id="context-meter-fill" class="hk-context-meter-fill"></span></span>
							<span id="context-meter-label" class="hk-context-meter-label"></span>
						</span>
						<button type="button" id="compact-trigger-btn" class="hk-compact-btn is-hidden" title="Compact conversation context (/compact)">/compact</button>
						<span id="hint-shortcut" class="hk-shortcut">${shortcutText}</span>
					</div>
				</div>
				<form id="prompt-form" class="hk-composer-card">
					<div id="chat-context-chips" class="hk-context-chips" aria-label="Attached context"></div>
					<div id="top-options" class="hk-top-options">${topOptionsHtml}</div>
					<textarea
						id="prompt-input"
						class="hk-textarea"
						rows="2"
						placeholder="${escapeHtml(config.placeholder)}"
						aria-label="Prompt input"
						aria-autocomplete="list"
						aria-expanded="false"
						aria-controls="mention-picker"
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
	</div>`;
}
