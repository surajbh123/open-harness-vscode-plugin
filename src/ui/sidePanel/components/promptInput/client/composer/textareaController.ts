import { UI_TEXT } from '../../../../../../constants';
import type { InlineMentionSpan } from '../../../../../../stateStore/context/contextTypes';
import { parseLocalSlashCommand } from '../../localSlashCommands';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';

/** Hooks provided by the mention picker so textarea events coordinate cleanly with autocomplete. */
export interface TextareaMentionHooks {
	handleInput: () => void;
	handleKeyDown: (event: KeyboardEvent) => boolean;
	closePicker: () => void;
}

/** Optional hooks provided by the option dropdown so keyboard events coordinate cleanly. */
export interface TextareaDropdownHooks {
	handleKeyDown: (event: KeyboardEvent) => boolean;
	closeDropdown: () => void;
}

/** Controller interface for the prompt textarea and Send/Stop submit flow. */
export interface TextareaController {
	autoResize(): void;
	updateSendButtonState(): void;
	submitPrompt(): void;
}

const SUPPORTED_PASTE_IMAGE_MIMES = new Set([
	'image/png',
	'image/jpeg',
	'image/webp',
	'image/gif',
]);

/**
 * Manages prompt textarea auto-resizing, Send (`↑`) vs. Stop (`■`) button state,
 * Enter/Shift+Enter submission, `Escape` mid-turn cancellation, clipboard image paste,
 * and inline mention serialization.
 */
export function createTextareaController(
	state: ComposerState,
	promptForm: HTMLFormElement,
	promptInput: HTMLTextAreaElement,
	sendButton: HTMLButtonElement,
	vscode: VsCodeWebviewApi,
	mentionHooks: TextareaMentionHooks,
	dropdownHooks?: TextareaDropdownHooks,
	slashHooks?: TextareaMentionHooks
): TextareaController {
	/** Updates `#send-button` between Send (`↑`) and Stop (`■`) depending on turn activity and input text. */
	function updateSendButtonState(): void {
		const isRunning = Boolean(state.harness.activeTurn);
		const hasText = promptInput.value.trim().length > 0;
		const parsedLocal = hasText ? parseLocalSlashCommand(promptInput.value) : null;

		if (parsedLocal?.command.allowDuringActiveTurn) {
			sendButton.classList.remove('is-stop');
			sendButton.innerHTML = state.icons['arrow-up'] || '↑';
			sendButton.title = `Run /${parsedLocal.command.name} command`;
			sendButton.setAttribute('aria-label', `Run /${parsedLocal.command.name} command`);
			sendButton.disabled = false;
			return;
		}

		if (isRunning && !hasText) {
			sendButton.disabled = false;
			sendButton.classList.add('is-stop');
			sendButton.innerHTML = state.icons.stop || '■';
			sendButton.title = 'Stop generating (Esc)';
			sendButton.setAttribute('aria-label', 'Stop generating');
			return;
		}

		sendButton.classList.remove('is-stop');
		sendButton.innerHTML = state.icons['arrow-up'] || '↑';
		sendButton.title = UI_TEXT.SEND_MESSAGE_TOOLTIP;
		sendButton.setAttribute('aria-label', UI_TEXT.SEND_MESSAGE_TOOLTIP);
		sendButton.disabled = !hasText || isRunning;
	}

	/** Cancels the currently streaming harness turn via extension host IPC. */
	function cancelActiveTurn(): void {
		const activeTurn = state.harness.activeTurn;
		if (!activeTurn) {
			return;
		}
		vscode.postMessage({
			type: 'cancelActiveTurn',
			conversationId: state.activeConversationId ?? undefined,
			turnId: activeTurn.turnId,
		});
	}

	/** Grows or shrinks the prompt textarea to fit its content up to 160px. */
	function autoResize(): void {
		promptInput.style.height = 'auto';
		promptInput.style.height = Math.min(promptInput.scrollHeight, 160) + 'px';
	}

	/** Submits prompt text, tracked inline mentions, and selected option values to the host. */
	function submitPrompt(): void {
		const isRunning = Boolean(state.harness.activeTurn);
		const rawText = promptInput.value;

		// Intercept built-in Zolari local slash commands (e.g. `/rename`) BEFORE turn gating
		// and BEFORE `hk-prompt-message-sent` so Bookmarks Split Mode and active streams stay intact.
		const parsedLocal = parseLocalSlashCommand(rawText);
		if (parsedLocal && (!isRunning || parsedLocal.command.allowDuringActiveTurn)) {
			mentionHooks.closePicker();
			slashHooks?.closePicker();
			dropdownHooks?.closeDropdown();
			vscode.postMessage({
				type: 'executeLocalSlashCommand',
				conversationId: state.activeConversationId ?? undefined,
				command: parsedLocal.command.name,
				args: parsedLocal.args,
			});
			promptInput.value = '';
			state.lastTextareaValue = '';
			state.trackedMentions = [];
			autoResize();
			updateSendButtonState();
			promptInput.focus();
			return;
		}

		if (isRunning) {
			if (!rawText.trim()) {
				cancelActiveTurn();
			}
			return;
		}
		if (!rawText.trim()) {
			return;
		}
		mentionHooks.closePicker();
		slashHooks?.closePicker();
		dropdownHooks?.closeDropdown();
		const inlineMentions: InlineMentionSpan[] = state.trackedMentions
			.filter((span) => span.end > span.start && span.contextId.length > 0)
			.map((span) => ({
				start: span.start,
				end: span.end,
				contextId: span.contextId,
			}));

		vscode.postMessage({
			type: 'sendMessage',
			conversationId: state.activeConversationId ?? undefined,
			text: rawText,
			...(inlineMentions.length > 0 ? { inlineMentions } : {}),
			selectedOptions: { ...state.optionValues },
		});
		window.dispatchEvent(new CustomEvent('hk-prompt-message-sent'));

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
		slashHooks?.handleInput();
		mentionHooks.handleInput();
	});

	promptInput.addEventListener('paste', (event: ClipboardEvent) => {
		const items = event.clipboardData?.items;
		if (!items) {
			return;
		}
		for (let i = 0; i < items.length; i += 1) {
			const item = items[i];
			if (item.kind === 'file' && SUPPORTED_PASTE_IMAGE_MIMES.has(item.type)) {
				const file = item.getAsFile();
				if (!file) {
					continue;
				}
				event.preventDefault();
				const reader = new FileReader();
				reader.onload = () => {
					if (typeof reader.result !== 'string') {
						return;
					}
					vscode.postMessage({
						type: 'attachImageData',
						conversationId: state.activeConversationId ?? undefined,
						displayName: file.name || `screenshot-${Date.now()}.png`,
						mimeType: item.type as
							| 'image/png'
							| 'image/jpeg'
							| 'image/webp'
							| 'image/gif',
						base64Data: reader.result,
					});
				};
				reader.readAsDataURL(file);
			}
		}
	});

	promptInput.addEventListener('keydown', (event: KeyboardEvent) => {
		if (dropdownHooks?.handleKeyDown(event)) {
			return;
		}
		if (slashHooks?.handleKeyDown(event)) {
			return;
		}
		if (mentionHooks.handleKeyDown(event)) {
			return;
		}
		if (event.key === 'Escape' && state.harness.activeTurn) {
			event.preventDefault();
			cancelActiveTurn();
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
