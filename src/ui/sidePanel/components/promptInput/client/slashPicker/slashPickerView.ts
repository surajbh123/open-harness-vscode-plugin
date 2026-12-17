import type { ComposerState } from '../state/composerState';

/** Slash command candidate rendered in `#slash-picker`. */
export interface SlashCommandEntry {
	name: string;
	description: string;
}

/**
 * Renders the floating `#slash-picker` popover above the composer with filtered
 * harness-advertised slash commands and keyboard selection highlight.
 */
export function renderSlashPickerView(
	pickerEl: HTMLElement | null,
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

	if (commands.length === 0) {
		const empty = document.createElement('div');
		empty.className = 'hk-mention-empty';
		empty.textContent = query
			? `No slash commands matching "/${query}".`
			: 'No slash commands advertised by the active harness.';
		body.appendChild(empty);
	} else {
		commands.forEach((cmd, index) => {
			const row = document.createElement('button');
			row.type = 'button';
			row.role = 'option';
			row.className = 'hk-mention-row' + (index === activeIndex ? ' is-active' : '');
			row.setAttribute('aria-selected', String(index === activeIndex));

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
			labelEl.textContent = cmd.name.startsWith('/') ? cmd.name : `/${cmd.name}`;
			textCol.appendChild(labelEl);

			if (cmd.description) {
				const descEl = document.createElement('span');
				descEl.className = 'hk-mention-row-subtitle';
				descEl.textContent = cmd.description;
				textCol.appendChild(descEl);
			}

			left.appendChild(textCol);
			row.appendChild(left);

			row.addEventListener('mouseenter', () => onHover(index));
			row.addEventListener('mousedown', (event) => {
				event.preventDefault();
				onSelect(cmd);
			});

			body.appendChild(row);
		});
	}

	pickerEl.appendChild(body);
	pickerEl.classList.remove('is-hidden');
}
