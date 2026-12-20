import { UI_TEXT } from '../../../../../../constants';
import type { ComposerState } from '../state/composerState';

/** Slash command candidate rendered in `#slash-picker`. */
export interface SlashCommandEntry {
	name: string;
	description: string;
	source: 'zolari' | 'harness';
	argsHint?: string;
	/** True when this harness command shares a name with a built-in Zolari command. */
	isShadowed?: boolean;
}

/**
 * Renders the floating `#slash-picker` popover above the composer with categorized
 * `ZOLARI COMMANDS` and `HARNESS COMMANDS` sections, ARIA listbox state synced to
 * `#prompt-input`, keyboard selection highlight, and shadowed-command hints.
 */
export function renderSlashPickerView(
	pickerEl: HTMLElement | null,
	promptInput: HTMLTextAreaElement,
	commands: readonly SlashCommandEntry[],
	activeIndex: number,
	query: string,
	state: ComposerState,
	onSelect: (command: SlashCommandEntry) => void,
	onHover: (index: number) => void
): void {
	if (!pickerEl) {
		return;
	}

	pickerEl.replaceChildren();

	const header = document.createElement('div');
	header.className = 'hk-mention-header';

	const badge = document.createElement('span');
	badge.className = 'hk-mention-trigger-badge';
	badge.textContent = '/';
	header.appendChild(badge);

	const hint = document.createElement('span');
	hint.className = 'hk-mention-header-hint';
	hint.textContent = query ? `Slash commands matching "/${query}"` : 'Available slash commands';
	header.appendChild(hint);

	pickerEl.appendChild(header);

	const body = document.createElement('div');
	body.className = 'hk-mention-body';

	const activeHarness = state.harness.availableHarnesses.find(
		(h) => h.id === state.harness.activeHarnessId
	);
	const harnessLabel = activeHarness?.displayName ?? 'Harness';

	if (commands.length === 0) {
		const empty = document.createElement('div');
		empty.className = 'hk-mention-empty';
		empty.textContent = query
			? `No slash commands matching "/${query}".`
			: 'No slash commands available.';
		body.appendChild(empty);
		promptInput.removeAttribute('aria-activedescendant');
	} else {
		let lastSource: 'zolari' | 'harness' | null = null;
		commands.forEach((cmd, index) => {
			if (cmd.source !== lastSource) {
				lastSource = cmd.source;
				const sectionHeader = document.createElement('div');
				sectionHeader.className = 'hk-mention-section-header';
				sectionHeader.textContent =
					cmd.source === 'zolari'
						? UI_TEXT.SLASH_SECTION_ZOLARI
						: UI_TEXT.SLASH_SECTION_HARNESS;
				body.appendChild(sectionHeader);
			}

			const optionId = `hk-slash-option-${index}`;
			const isActive = index === activeIndex;

			const row = document.createElement('button');
			row.id = optionId;
			row.type = 'button';
			row.role = 'option';
			row.className = 'hk-mention-row' + (isActive ? ' is-active' : '');
			row.setAttribute('aria-selected', String(isActive));

			const left = document.createElement('span');
			left.className = 'hk-mention-row-left';

			if (state.icons.slash) {
				const iconSpan = document.createElement('span');
				iconSpan.className = 'hk-mention-row-icon';
				iconSpan.innerHTML = state.icons.slash;
				left.appendChild(iconSpan);
			}

			const textCol = document.createElement('span');
			textCol.className = 'hk-mention-row-text';

			const labelEl = document.createElement('span');
			labelEl.className = 'hk-mention-row-label';
			const cleanName = cmd.name.replace(/^\/+/, '');
			const prefix = cmd.isShadowed ? `//${cleanName}` : `/${cleanName}`;
			labelEl.textContent = cmd.argsHint ? `${prefix} ${cmd.argsHint}` : prefix;
			textCol.appendChild(labelEl);

			const subtitleText = cmd.isShadowed
				? `Run via //${cleanName} to send directly to ${harnessLabel}`
				: cmd.description;
			if (subtitleText) {
				const descEl = document.createElement('span');
				descEl.className = 'hk-mention-row-subtitle';
				descEl.textContent = subtitleText;
				textCol.appendChild(descEl);
			}

			left.appendChild(textCol);
			row.appendChild(left);

			const sourceBadge = document.createElement('span');
			sourceBadge.className = 'hk-mention-badge';
			sourceBadge.textContent = cmd.source === 'zolari' ? 'Zolari' : harnessLabel;
			row.appendChild(sourceBadge);

			row.addEventListener('mouseenter', () => onHover(index));
			row.addEventListener('mousedown', (event) => {
				event.preventDefault();
				onSelect(cmd);
			});

			body.appendChild(row);
		});

		const clampedIndex = Math.max(0, Math.min(activeIndex, commands.length - 1));
		promptInput.setAttribute('aria-activedescendant', `hk-slash-option-${clampedIndex}`);
	}

	pickerEl.appendChild(body);

	const footer = document.createElement('div');
	footer.className = 'hk-mention-footer';
	footer.textContent = `${UI_TEXT.MENTION_FOOTER_NAV} · ${UI_TEXT.MENTION_FOOTER_SELECT} · ${UI_TEXT.SLASH_FOOTER_RENAME_HINT}`;
	pickerEl.appendChild(footer);

	pickerEl.classList.remove('is-hidden');
	promptInput.setAttribute('aria-expanded', 'true');
	promptInput.setAttribute('aria-controls', 'slash-picker');
}
