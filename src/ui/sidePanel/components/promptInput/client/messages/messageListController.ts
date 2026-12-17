import {
	formatLineRange,
	getFileBaseName,
} from '../../../../../../stateStore/context/contextTypes';
import type { UserMessage } from '../../../../../../stateStore/messageStore';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';
import { renderMessageTextWithInlineRefs } from './inlineRefsRenderer';
import {
	renderQuickActionRows,
	renderUserContextRows,
} from './referenceRowsRenderer';

/** Public interface for rendering and syncing chat messages in `#message-list`. */
export interface MessageListController {
	appendMessage(message: UserMessage): void;
	syncMessages(messages: readonly UserMessage[] | undefined): void;
}

/**
 * Manages `#message-list` rendering, inline clickable reference pills, stacked
 * attached-context summary rows, quick-action reference rows, empty state, and auto-scroll.
 */
export function createMessageListController(
	state: ComposerState,
	messageListEl: HTMLElement,
	emptyState: HTMLElement | null,
	vscode: VsCodeWebviewApi
): MessageListController {
	/** Appends a single message bubble (user or assistant) safely to `#message-list` and scrolls down. */
	function appendMessage(message: UserMessage): void {
		if (emptyState) {
			emptyState.style.display = 'none';
		}

		const role = message.role ?? 'user';
		const item = document.createElement('div');
		item.className = `hk-message-item hk-message-item--${role}`;
		item.dataset.messageId = message.id;

		// Legacy fallback: render line-only chips if message predates `attachedContext`.
		if (
			(!message.attachedContext || message.attachedContext.length === 0) &&
			message.attachedSelections &&
			message.attachedSelections.length > 0
		) {
			const chipsRow = document.createElement('div');
			chipsRow.className = 'hk-message-chips';
			for (const chunk of message.attachedSelections) {
				const chipBtn = document.createElement('button');
				chipBtn.type = 'button';
				chipBtn.className = 'hk-message-chip';
				chipBtn.title = `${chunk.fileName} (${formatLineRange(chunk.startLine, chunk.endLine)})`;
				chipBtn.textContent = `${getFileBaseName(chunk.fileName)}:${formatLineRange(chunk.startLine, chunk.endLine)}`;
				chipBtn.addEventListener('click', () => {
					vscode.postMessage({
						type: 'openSelection',
						fileName: chunk.fileName,
						startLine: chunk.startLine,
						endLine: chunk.endLine,
					});
				});
				chipsRow.appendChild(chipBtn);
			}
			item.appendChild(chipsRow);
		}

		const textNode = document.createElement('div');
		textNode.className = 'hk-message-text';
		renderMessageTextWithInlineRefs(textNode, message, state.icons, vscode);
		item.appendChild(textNode);

		if (message.attachedContext && message.attachedContext.length > 0) {
			item.appendChild(
				renderUserContextRows(message.attachedContext, state.icons, vscode)
			);
		}

		if (message.references && message.references.length > 0) {
			item.appendChild(
				renderQuickActionRows(message.references, state.icons, vscode)
			);
		}

		messageListEl.appendChild(item);
		messageListEl.scrollTop = messageListEl.scrollHeight;
	}

	/** Replaces all rendered message bubbles with the provided message list. */
	function syncMessages(messages: readonly UserMessage[] | undefined): void {
		const existingItems = messageListEl.querySelectorAll('.hk-message-item');
		existingItems.forEach((node) => node.remove());

		if (!messages || messages.length === 0) {
			if (emptyState) {
				emptyState.style.display = '';
			}
			return;
		}

		for (const message of messages) {
			appendMessage(message);
		}
	}

	return {
		appendMessage,
		syncMessages,
	};
}
