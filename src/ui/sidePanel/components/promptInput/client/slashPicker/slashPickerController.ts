import {
	LOCAL_SLASH_COMMANDS,
	isLocalSlashCommandName,
} from '../../localSlashCommands';
import type { ComposerState } from '../state/composerState';
import { ActiveSlashTrigger, detectSlashTrigger } from './slashParser';
import { SlashCommandEntry, renderSlashPickerView } from './slashPickerView';

/** Public interface for the floating `/` slash-command picker controller. */
export interface SlashPickerController {
	handleInput(): void;
	handleKeyDown(event: KeyboardEvent): boolean;
	closePicker(): void;
}

/** Scores a slash command against a lowercase query (`2` = prefix, `1` = substring, `0` = no match). */
function matchCommandScore(
	cleanName: string,
	description: string,
	aliases: readonly string[] | undefined,
	lowerQuery: string
): number {
	if (!lowerQuery) {
		return 2;
	}
	if (cleanName.startsWith(lowerQuery)) {
		return 2;
	}
	if (aliases?.some((alias) => alias.toLowerCase().startsWith(lowerQuery))) {
		return 2;
	}
	if (
		cleanName.includes(lowerQuery) ||
		description.toLowerCase().includes(lowerQuery) ||
		aliases?.some((alias) => alias.toLowerCase().includes(lowerQuery))
	) {
		return 1;
	}
	return 0;
}

/**
 * Manages the floating `/` slash-command & skill picker above the prompt composer,
 * merging built-in Zolari local commands (`/rename`) with dynamically advertised
 * `state.harness.slashCommands` (even when the active harness advertises zero commands).
 */
export function createSlashPickerController(
	state: ComposerState,
	pickerEl: HTMLElement | null,
	promptInput: HTMLTextAreaElement,
	onInsert: () => void
): SlashPickerController {
	let isOpen = false;
	let activeTrigger: ActiveSlashTrigger | null = null;
	let filteredCommands: SlashCommandEntry[] = [];
	let activeIndex = 0;

	/** Closes `#slash-picker`, resets navigation state, and restores `#prompt-input` ARIA attributes. */
	function closePicker(): void {
		if (!isOpen) {
			return;
		}
		isOpen = false;
		activeTrigger = null;
		filteredCommands = [];
		activeIndex = 0;
		if (pickerEl) {
			pickerEl.classList.add('is-hidden');
			pickerEl.replaceChildren();
		}
		promptInput.setAttribute('aria-expanded', 'false');
		promptInput.setAttribute('aria-controls', 'mention-picker');
		promptInput.removeAttribute('aria-activedescendant');
	}

	/** Replaces the active `/query` prefix with the chosen slash command + trailing space. */
	function selectCommand(command: SlashCommandEntry): void {
		if (!activeTrigger) {
			return;
		}
		const cleanName = command.name.replace(/^\/+/, '');
		const prefix = command.isShadowed ? `//${cleanName}` : `/${cleanName}`;
		const insertion = `${prefix} `;
		const after = promptInput.value.slice(activeTrigger.end);
		promptInput.value = insertion + after;
		const nextCaret = insertion.length;
		promptInput.setSelectionRange(nextCaret, nextCaret);
		closePicker();
		onInsert();
		promptInput.focus();
	}

	/** Re-renders `#slash-picker` with the current filtered commands and focus index. */
	function render(): void {
		if (!activeTrigger) {
			return;
		}
		renderSlashPickerView(
			pickerEl,
			promptInput,
			filteredCommands,
			activeIndex,
			activeTrigger.query,
			state,
			selectCommand,
			(index) => {
				activeIndex = index;
				render();
			}
		);
	}

	/** Evaluates the textarea value/caret for a leading `/` trigger and updates the picker. */
	function handleInput(): void {
		const caret = promptInput.selectionStart ?? 0;
		const trigger = detectSlashTrigger(promptInput.value, caret);
		if (!trigger) {
			closePicker();
			return;
		}

		activeTrigger = trigger;
		const lowerQuery = trigger.query.toLowerCase();

		const localMatches: Array<{ entry: SlashCommandEntry; score: number }> = [];
		for (const def of LOCAL_SLASH_COMMANDS) {
			const score = matchCommandScore(def.name, def.description, def.aliases, lowerQuery);
			if (score > 0) {
				localMatches.push({
					score,
					entry: {
						name: def.name,
						description: def.description,
						source: 'zolari',
						argsHint: def.argsHint,
					},
				});
			}
		}
		localMatches.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));

		const harnessMatches: Array<{ entry: SlashCommandEntry; score: number }> = [];
		for (const cmd of state.harness.slashCommands) {
			const cleanName = cmd.name.replace(/^\/+/, '').toLowerCase();
			const score = matchCommandScore(cleanName, cmd.description, undefined, lowerQuery);
			if (score > 0) {
				harnessMatches.push({
					score,
					entry: {
						name: cmd.name,
						description: cmd.description,
						source: 'harness',
						isShadowed: isLocalSlashCommandName(cleanName),
					},
				});
			}
		}
		harnessMatches.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));

		filteredCommands = [
			...localMatches.map((m) => m.entry),
			...harnessMatches.map((m) => m.entry),
		];
		activeIndex = 0;
		isOpen = true;
		render();
	}

	/** Handles keyboard navigation (`ArrowDown`, `ArrowUp`, `Enter`, `Tab`, `Escape`) while open. */
	function handleKeyDown(event: KeyboardEvent): boolean {
		if (!isOpen) {
			return false;
		}
		if (event.key === 'Escape') {
			event.preventDefault();
			closePicker();
			return true;
		}
		if (filteredCommands.length === 0) {
			return false;
		}
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			activeIndex = (activeIndex + 1) % filteredCommands.length;
			render();
			return true;
		}
		if (event.key === 'ArrowUp') {
			event.preventDefault();
			activeIndex = (activeIndex - 1 + filteredCommands.length) % filteredCommands.length;
			render();
			return true;
		}
		if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
			event.preventDefault();
			const picked = filteredCommands[activeIndex];
			if (picked) {
				selectCommand(picked);
			}
			return true;
		}
		return false;
	}

	// Dismiss picker when clicking outside the popover and prompt textarea.
	document.addEventListener('mousedown', (event: MouseEvent) => {
		if (!isOpen) {
			return;
		}
		const target = event.target as Node | null;
		if (!target) {
			return;
		}
		if (pickerEl?.contains(target) || promptInput.contains(target)) {
			return;
		}
		closePicker();
	});

	return {
		handleInput,
		handleKeyDown,
		closePicker,
	};
}
