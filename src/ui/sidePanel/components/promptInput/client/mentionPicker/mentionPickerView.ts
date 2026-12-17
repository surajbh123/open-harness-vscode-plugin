import { UI_TEXT } from '../../../../../../constants';
import type {
	ContextSearchCandidate,
	ContextTrigger,
} from '../../../../../../stateStore/context/contextTypes';
import type { ComposerState } from '../state/composerState';

/** Flattened ordered list of visible picker candidates across all sections. */
export function getFlattenedCandidates(
	state: ComposerState
): ContextSearchCandidate[] {
	return [
		...state.picker.folders,
		...state.picker.files,
		...state.picker.lines,
	];
}

/** Returns the header hint text describing the active mention trigger mode. */
function getTriggerHeaderHint(trigger: ContextTrigger | null): string {
	if (trigger === '@F:') {
		return UI_TEXT.MENTION_HINT_FOLDER;
	}
	if (trigger === '@@') {
		return UI_TEXT.MENTION_HINT_CONTEXT;
	}
	return UI_TEXT.MENTION_HINT_AT;
}

/** Returns the empty-state message for the active mention trigger mode. */
function getTriggerEmptyCopy(trigger: ContextTrigger | null): string {
	if (trigger === '@F:') {
		return UI_TEXT.MENTION_EMPTY_FOLDERS;
	}
	if (trigger === '@@') {
		return UI_TEXT.MENTION_EMPTY_CONTEXT;
	}
	return UI_TEXT.MENTION_EMPTY_FILES;
}

/**
 * Renders the floating categorised `@` / `@F:` / `@@` autocomplete popover above
 * the composer card, keeping ARIA attributes synchronized with keyboard navigation.
 */
export function renderMentionPickerView(
	pickerEl: HTMLElement,
	textarea: HTMLTextAreaElement,
	state: ComposerState,
	onHoverIndex: (index: number) => void,
	onSelectCandidate: (candidate: ContextSearchCandidate) => void
): void {
	if (!state.picker.isOpen) {
		pickerEl.classList.add('is-hidden');
		pickerEl.replaceChildren();
		textarea.setAttribute('aria-expanded', 'false');
		textarea.removeAttribute('aria-activedescendant');
		return;
	}

	pickerEl.classList.remove('is-hidden');
	pickerEl.replaceChildren();
	textarea.setAttribute('aria-expanded', 'true');

	// Header hint bar
	const header = document.createElement('div');
	header.className = 'hk-mention-header';

	const triggerBadge = document.createElement('span');
	triggerBadge.className = 'hk-mention-trigger-badge';
	triggerBadge.textContent = state.picker.trigger ?? '@';
	header.appendChild(triggerBadge);

	const hintSpan = document.createElement('span');
	hintSpan.className = 'hk-mention-header-hint';
	hintSpan.textContent = getTriggerHeaderHint(state.picker.trigger);
	header.appendChild(hintSpan);

	pickerEl.appendChild(header);

	// Scrollable results body
	const body = document.createElement('div');
	body.className = 'hk-mention-body';

	const sections: Array<{ title: string; items: ContextSearchCandidate[] }> = [
		{ title: 'FOLDERS', items: state.picker.folders },
		{ title: 'FILES', items: state.picker.files },
		{ title: 'LINES', items: state.picker.lines },
	].filter((section) => section.items.length > 0);

	if (sections.length === 0) {
		const empty = document.createElement('div');
		empty.className = 'hk-mention-empty';
		empty.textContent = getTriggerEmptyCopy(state.picker.trigger);
		body.appendChild(empty);
		textarea.removeAttribute('aria-activedescendant');
	} else {
		let flatIndex = 0;
		let activeOptionId = '';

		for (const section of sections) {
			const groupLabel = document.createElement('div');
			groupLabel.className = 'hk-mention-section-header';
			groupLabel.textContent = section.title;
			body.appendChild(groupLabel);

			for (const candidate of section.items) {
				const currentIndex = flatIndex;
				flatIndex += 1;
				const isActive = currentIndex === state.picker.activeIndex;
				const optionId = `hk-mention-option-${currentIndex}`;
				if (isActive) {
					activeOptionId = optionId;
				}

				const row = document.createElement('button');
				row.type = 'button';
				row.id = optionId;
				row.className = `hk-mention-row${isActive ? ' is-active' : ''}`;
				row.setAttribute('role', 'option');
				row.setAttribute('aria-selected', isActive ? 'true' : 'false');
				row.dataset.index = String(currentIndex);

				const left = document.createElement('span');
				left.className = 'hk-mention-row-left';

				const iconWrap = document.createElement('span');
				iconWrap.className = `hk-mention-row-icon hk-mention-row-icon--${candidate.kind}`;
				iconWrap.innerHTML = state.icons[candidate.kind] ?? '';
				left.appendChild(iconWrap);

				const textWrap = document.createElement('span');
				textWrap.className = 'hk-mention-row-text';

				const primary = document.createElement('span');
				primary.className = 'hk-mention-row-label';
				primary.textContent = candidate.displayName;
				textWrap.appendChild(primary);

				if (candidate.subtitle) {
					const subtitle = document.createElement('span');
					subtitle.className = 'hk-mention-row-subtitle';
					subtitle.textContent = candidate.subtitle;
					textWrap.appendChild(subtitle);
				}

				left.appendChild(textWrap);

				const badge = document.createElement('span');
				badge.className = `hk-mention-badge hk-mention-badge--${candidate.kind}`;
				badge.textContent = candidate.badge;

				row.appendChild(left);
				row.appendChild(badge);

				row.addEventListener('mouseenter', () => {
					if (state.picker.activeIndex !== currentIndex) {
						onHoverIndex(currentIndex);
					}
				});

				row.addEventListener('mousedown', (event) => {
					event.preventDefault();
					onSelectCandidate(candidate);
				});

				body.appendChild(row);
			}
		}

		if (activeOptionId) {
			textarea.setAttribute('aria-activedescendant', activeOptionId);
			const activeEl = body.querySelector<HTMLElement>(`#${activeOptionId}`);
			activeEl?.scrollIntoView({ block: 'nearest' });
		}
	}

	pickerEl.appendChild(body);

	// Footer keyboard hints
	const footer = document.createElement('div');
	footer.className = 'hk-mention-footer';
	for (const label of [
		UI_TEXT.MENTION_FOOTER_NAV,
		UI_TEXT.MENTION_FOOTER_SELECT,
		UI_TEXT.MENTION_FOOTER_CLOSE,
	]) {
		const hint = document.createElement('span');
		hint.className = 'hk-mention-footer-item';
		hint.textContent = label;
		footer.appendChild(hint);
	}
	pickerEl.appendChild(footer);
}
