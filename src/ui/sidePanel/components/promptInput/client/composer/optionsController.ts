import { UI_TEXT } from '../../../../../../constants';
import type { PromptOptionValue } from '../../../../../../stateStore/messageStore';
import type { PromptInputConfig, PromptOptionItem } from '../../config';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';

/** DOM element references managed by the composer options controller. */
export interface OptionsControllerElements {
	promptForm: HTMLFormElement;
	promptInput: HTMLTextAreaElement;
	hintBar: HTMLElement | null;
	hintTextEl: HTMLElement | null;
	hintShortcutEl: HTMLElement | null;
	topOptionsEl: HTMLElement | null;
	footerLeftEl: HTMLElement | null;
	footerRightEl: HTMLElement | null;
}

/** Controller interface for composer toolbar options and configuration updates. */
export interface OptionsController {
	applyConfig(config: PromptInputConfig): void;
}

/** Returns a flattened list of all configured option items across every composer slot. */
function getAllOptions(config: PromptInputConfig): PromptOptionItem[] {
	return [
		...(config.topOptions ?? []),
		...(config.footerLeftOptions ?? []),
		...(config.footerRightActions ?? []),
	];
}

/**
 * Manages declarative toolbar options (`+ Add`, `Agent`, `Local`, `Default`,
 * `Efficiency`, settings, mic) and config updates. Intercepts the `+ Add` pill
 * to trigger the host context picker instead of logging a no-op option action.
 */
export function createOptionsController(
	state: ComposerState,
	elements: OptionsControllerElements,
	vscode: VsCodeWebviewApi,
	onDisplayModeChange: () => void
): OptionsController {
	/** Populates the local option state map from enabled items with initial values. */
	function seedOptionValues(config: PromptInputConfig): void {
		for (const item of getAllOptions(config)) {
			if (item.enabled === false) {
				continue;
			}
			if (item.value !== undefined) {
				state.optionValues[item.id] = item.value;
			}
		}
	}

	/** Finds an option item in the active configuration by its ID. */
	function findOptionById(optionId: string): PromptOptionItem | undefined {
		return getAllOptions(state.config).find((item) => item.id === optionId);
	}

	/** Builds a styled button element for a single composer option item. */
	function buildOptionButton(item: PromptOptionItem): HTMLButtonElement {
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.dataset.optionId = item.id;
		btn.dataset.variant = item.variant;
		const tooltip = item.tooltip || item.label || item.id;
		btn.title = tooltip;
		btn.setAttribute('aria-label', tooltip);

		const currentVal =
			state.optionValues[item.id] !== undefined ? state.optionValues[item.id] : item.value;
		const iconMarkup = item.icon && state.icons[item.icon] ? state.icons[item.icon] : '';

		if (item.variant === 'icon') {
			btn.className = 'hk-icon-btn' + (currentVal === true ? ' is-active' : '');
			btn.innerHTML = iconMarkup;
			return btn;
		}

		if (item.variant === 'dropdown') {
			btn.className = 'hk-dropdown-btn';
			btn.innerHTML = iconMarkup;
			const labelSpan = document.createElement('span');
			labelSpan.className = 'hk-option-label';
			labelSpan.textContent = typeof currentVal === 'string' ? currentVal : (item.label || '');
			btn.appendChild(labelSpan);
			btn.insertAdjacentHTML('beforeend', state.icons.chevron || '');
			return btn;
		}

		const isDashed = item.variant === 'dashed';
		btn.className =
			(isDashed ? 'hk-pill hk-pill-dashed' : 'hk-pill') +
			(!isDashed && currentVal === true ? ' is-active' : '');
		btn.innerHTML = iconMarkup;
		const labelSpan = document.createElement('span');
		labelSpan.className = 'hk-option-label';
		labelSpan.textContent = item.label || '';
		btn.appendChild(labelSpan);
		return btn;
	}

	/** Replaces all children in a composer slot container with enabled option buttons. */
	function renderSlot(container: HTMLElement | null, items: PromptOptionItem[] | undefined): void {
		if (!container) {
			return;
		}
		container.replaceChildren();
		for (const item of items ?? []) {
			if (item.enabled === false) {
				continue;
			}
			container.appendChild(buildOptionButton(item));
		}
	}

	/** Applies a new composer configuration to the placeholder, hint bar, and option slots. */
	function applyConfig(config: PromptInputConfig): void {
		state.config = config;
		if (config.contextDisplayMode) {
			state.contextDisplayMode = config.contextDisplayMode;
			onDisplayModeChange();
		}
		seedOptionValues(config);
		elements.promptInput.placeholder = config.placeholder || UI_TEXT.DEFAULT_PLACEHOLDER;

		if (elements.hintBar && elements.hintTextEl && elements.hintShortcutEl) {
			if (config.headerHint) {
				elements.hintBar.classList.remove('is-hidden');
				elements.hintTextEl.textContent = config.headerHint.text || '';
				elements.hintShortcutEl.textContent = config.headerHint.shortcut || '';
			} else {
				elements.hintBar.classList.add('is-hidden');
			}
		}

		renderSlot(elements.topOptionsEl, config.topOptions);
		renderSlot(elements.footerLeftEl, config.footerLeftOptions);
		renderSlot(elements.footerRightEl, config.footerRightActions);
	}

	/** Handles delegated clicks on composer option buttons, routing `+ Add` to the context picker. */
	function handleOptionClick(event: MouseEvent): void {
		const target = event.target;
		if (!(target instanceof Element)) {
			return;
		}
		const button = target.closest<HTMLButtonElement>('button[data-option-id]');
		if (!button || !button.dataset.optionId) {
			return;
		}
		const optionId = button.dataset.optionId;
		if (optionId === 'add') {
			vscode.postMessage({ type: 'openAddContextPicker' });
			return;
		}

		const option = findOptionById(optionId);
		if (!option) {
			return;
		}

		let nextValue: PromptOptionValue | undefined = state.optionValues[optionId];

		if (
			option.variant === 'dropdown' &&
			Array.isArray(option.choices) &&
			option.choices.length > 0
		) {
			const currentIndex = typeof nextValue === 'string' ? option.choices.indexOf(nextValue) : -1;
			nextValue = option.choices[(currentIndex + 1) % option.choices.length];
			state.optionValues[optionId] = nextValue;
			const labelSpan = button.querySelector('.hk-option-label');
			if (labelSpan) {
				labelSpan.textContent = nextValue;
			}
		} else if (typeof option.value === 'boolean') {
			nextValue = !(state.optionValues[optionId] === true);
			state.optionValues[optionId] = nextValue;
			button.classList.toggle('is-active', nextValue);
		}

		vscode.postMessage({
			type: 'optionAction',
			optionId,
			value: nextValue,
		});
	}

	seedOptionValues(state.config);
	elements.promptForm.addEventListener('click', handleOptionClick);

	return { applyConfig };
}
