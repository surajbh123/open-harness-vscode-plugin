import type { ComposerState } from '../state/composerState';
import { ActiveSlashTrigger, detectSlashTrigger } from './slashParser';
import { SlashCommandEntry, renderSlashPickerView } from './slashPickerView';

/** Public interface for the floating `/` slash-command picker controller. */
export interface SlashPickerController {
	handleInput(): void;
	handleKeyDown(event: KeyboardEvent): boolean;
	closePicker(): void;
}

/**
 * Manages the floating `/` slash-command & skill picker above the prompt composer,
 * filtering dynamically advertised `state.harness.slashCommands` and inserting
 * selected commands cleanly at the start of `#prompt-input`.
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

	/** Closes `#slash-picker` and resets local navigation state. */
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
	}

	/** Replaces the active `/query` prefix with the chosen slash command + trailing space. */
	function selectCommand(command: SlashCommandEntry): void {
		if (!activeTrigger) {
			return;
		}
		const normalized = command.name.startsWith('/') ? command.name : `/${command.name}`;
		const insertion = `${normalized} `;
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
		if (!trigger || state.harness.slashCommands.length === 0) {
			closePicker();
			return;
		}

		activeTrigger = trigger;
		const lowerQuery = trigger.query.toLowerCase();
		filteredCommands = state.harness.slashCommands.filter((cmd) => {
			const cleanName = cmd.name.replace(/^\//, '').toLowerCase();
			return (
				cleanName.includes(lowerQuery) ||
				cmd.description.toLowerCase().includes(lowerQuery)
			);
		});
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
		if (event.key === 'Enter' || event.key === 'Tab') {
			event.preventDefault();
			const picked = filteredCommands[activeIndex];
			if (picked) {
				selectCommand(picked);
			}
			return true;
		}
		return false;
	}

	return {
		handleInput,
		handleKeyDown,
		closePicker,
	};
}
