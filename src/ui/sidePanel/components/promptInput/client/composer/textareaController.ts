import type { InlineMentionSpan } from '../../../../../../stateStore/context/contextTypes';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';

/** Hooks provided by the mention picker so textarea events coordinate cleanly with autocomplete. */
export interface TextareaMentionHooks {
	handleInput: () => void;
	handleKeyDown: (event: KeyboardEvent) => boolean;
	closePicker: () => void;
}

/** Controller interface for the prompt textarea and submit flow. */
export interface TextareaController {
	autoResize(): void;
	updateSendButtonState(): void;
	submitPrompt(): void;
}

/**
 * Manages prompt textarea auto-resizing, Send button enablement, Enter/Shift+Enter
 * keyboard submission, and inline mention span serialization on submit.
 */
export function createTextareaController(
	state: ComposerState,
	promptForm: HTMLFormElement,
	promptInput: HTMLTextAreaElement,
	sendButton: HTMLButtonElement,
	vscode: VsCodeWebviewApi,
	mentionHooks: TextareaMentionHooks
): TextareaController {
	/** Disables the Send button when the textarea is empty or whitespace-only. */
	function updateSendButtonState(): void {
		sendButton.disabled = promptInput.value.trim().length === 0;
	}

	/** Grows or shrinks the prompt textarea to fit its content up to 160px. */
	function autoResize(): void {
		promptInput.style.height = 'auto';
		promptInput.style.height = Math.min(promptInput.scrollHeight, 160) + 'px';
	}

	/** Submits prompt text, tracked inline mentions, and selected option values to the host. */
	function submitPrompt(): void {
		const rawText = promptInput.value;
		if (!rawText.trim()) {
			return;
		}
		mentionHooks.closePicker();
		const inlineMentions: InlineMentionSpan[] = state.trackedMentions
			.filter((span) => span.end > span.start && span.contextId.length > 0)
			.map((span) => ({
				start: span.start,
				end: span.end,
				contextId: span.contextId,
			}));

		vscode.postMessage({
			type: 'sendMessage',
			text: rawText,
			...(inlineMentions.length > 0 ? { inlineMentions } : {}),
			selectedOptions: { ...state.optionValues },
		});

		promptInput.value = '';
		state.lastTextareaValue = '';
		state.trackedMentions = [];
		autoResize();
		updateSendButtonState();
		promptInput.focus();
	}

	promptForm.addEventListener('submit', (event: SubmitEvent) => {
		event.preventDefault();
		submitPrompt();
	});

	promptInput.addEventListener('input', () => {
		autoResize();
		updateSendButtonState();
		mentionHooks.handleInput();
	});

	promptInput.addEventListener('keydown', (event: KeyboardEvent) => {
		if (mentionHooks.handleKeyDown(event)) {
			return;
		}
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			submitPrompt();
		}
	});

	updateSendButtonState();

	return {
		autoResize,
		updateSendButtonState,
		submitPrompt,
	};
}
