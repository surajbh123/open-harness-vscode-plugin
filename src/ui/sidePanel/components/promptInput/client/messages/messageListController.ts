import {
	formatLineRange,
	getFileBaseName,
} from '../../../../../../stateStore/context/contextTypes';
import type { ChatMessageStatus, UserMessage } from '../../../../../../stateStore/messageTypes';
import type {
	AgentQuestionViewModel,
	HarnessStateSnapshot,
	ToolApprovalViewModel,
	ToolCallViewModel,
	TurnUsageSnapshot,
} from '../../config';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';
import {
	renderAgentQuestionCard,
	renderToolApprovalCard,
} from './approvalCardRenderer';
import {
	appendAssistantTurnTextDelta,
	appendAssistantTurnThoughtDelta,
	finalizeAssistantTurnElement,
	renderAssistantTurnElement,
	renderHarnessAuthBanner,
	updateAssistantTurnPlan,
	updateAssistantTurnUsage,
} from './assistantTurnRenderer';
import { renderMessageTextWithInlineRefs } from './inlineRefsRenderer';
import {
	renderQuickActionRows,
	renderUserContextRows,
} from './referenceRowsRenderer';
import { upsertToolCallCard } from './toolCallCardRenderer';

/** Public interface for rendering, streaming, and syncing chat messages in `#message-list`. */
export interface MessageListController {
	appendMessage(message: UserMessage): void;
	syncMessages(messages: readonly UserMessage[] | undefined): void;
	clearForConversationSwitch(): void;
	isPinnedToBottom(): boolean;
	restoreScrollPosition(scrollTop: number, pinned: boolean): void;
	handleTurnStarted(
		messageId: string,
		turnId: string,
		harnessId: string,
		placeholder?: UserMessage
	): void;
	appendAssistantTextDelta(messageId: string, delta: string): void;
	appendAssistantThoughtDelta(messageId: string, delta: string): void;
	updateTurnPlan(messageId: string, steps: ReadonlyArray<{ title: string; status: string }>): void;
	updateToolCall(messageId: string, toolCall: ToolCallViewModel): void;
	updateTurnUsage(messageId: string, usage: TurnUsageSnapshot): void;
	showToolApproval(
		messageId: string,
		request: ToolApprovalViewModel,
		conversationId?: string
	): void;
	showAgentQuestion(
		messageId: string,
		request: AgentQuestionViewModel,
		conversationId?: string
	): void;
	completeAssistantTurn(
		messageId: string,
		status: ChatMessageStatus,
		finalMessage?: UserMessage,
		errorMessage?: string
	): void;
	syncAuthBanner(snapshot: HarnessStateSnapshot): void;
}

/**
 * Manages `#message-list` rendering, inline clickable reference pills, compact
 * attached-context pill grids, live streaming assistant turn bubbles, 1-click
 * `terminal-auth` login banners, empty state, and auto-scroll.
 */
export function createMessageListController(
	state: ComposerState,
	messageListEl: HTMLElement,
	emptyState: HTMLElement | null,
	vscode: VsCodeWebviewApi
): MessageListController {
	const AUTO_SCROLL_THRESHOLD_PX = 48;
	let isPinnedToBottom = true;

	const jumpBottomBtn = document.createElement('button');
	jumpBottomBtn.type = 'button';
	jumpBottomBtn.className = 'hk-scroll-bottom-btn is-hidden';
	jumpBottomBtn.title = 'Jump to latest output';
	jumpBottomBtn.textContent = '↓ Jump to bottom';
	jumpBottomBtn.addEventListener('click', () => {
		isPinnedToBottom = true;
		scrollToBottom(true);
	});
	messageListEl.appendChild(jumpBottomBtn);

	/** Evaluates whether the user viewport is currently anchored near the bottom of `#message-list`. */
	function updateScrollPinState(): void {
		const distanceFromBottom =
			messageListEl.scrollHeight - messageListEl.scrollTop - messageListEl.clientHeight;
		isPinnedToBottom = distanceFromBottom <= AUTO_SCROLL_THRESHOLD_PX;
		jumpBottomBtn.classList.toggle('is-hidden', isPinnedToBottom);
	}

	messageListEl.addEventListener('scroll', updateScrollPinState, { passive: true });

	/** Finds an existing rendered message bubble element by its message ID. */
	function findMessageElement(messageId: string): HTMLElement | null {
		const nodes = messageListEl.querySelectorAll<HTMLElement>('.hk-message-item');
		for (const node of nodes) {
			if (node.dataset.messageId === messageId) {
				return node;
			}
		}
		return null;
	}

	/** Scrolls `#message-list` to the bottom when pinned or forced; otherwise reveals the Jump-to-Bottom button. */
	function scrollToBottom(force = false): void {
		if (force || isPinnedToBottom) {
			messageListEl.scrollTop = messageListEl.scrollHeight;
			isPinnedToBottom = true;
			jumpBottomBtn.classList.add('is-hidden');
			return;
		}
		jumpBottomBtn.classList.remove('is-hidden');
	}

	/** Schedules a post-frame scroll sync so rAF-batched Markdown updates stay pinned to the bottom. */
	function scheduleScrollToBottom(): void {
		if (!isPinnedToBottom) {
			jumpBottomBtn.classList.remove('is-hidden');
			return;
		}
		window.requestAnimationFrame(() => {
			if (isPinnedToBottom) {
				messageListEl.scrollTop = messageListEl.scrollHeight;
			}
		});
	}

	/** Builds the DOM element for a single user, assistant, or system-divider message. */
	function buildMessageElement(message: UserMessage): HTMLDivElement {
		const role = message.role ?? 'user';
		if (role === 'assistant') {
			return renderAssistantTurnElement(message, state, vscode);
		}
		if (role === 'system') {
			const divider = document.createElement('div');
			divider.className = 'hk-message-item hk-message-item--system';
			divider.dataset.messageId = message.id;
			divider.setAttribute('role', 'note');
			const label = document.createElement('span');
			label.className = 'hk-system-divider-label';
			label.textContent = message.text || 'Session updated';
			divider.appendChild(label);
			return divider;
		}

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

		const promptRow = document.createElement('div');
		promptRow.className = 'hk-message-prompt';

		const promptIcon = document.createElement('span');
		promptIcon.className = 'hk-message-prompt-icon';
		promptIcon.setAttribute('aria-hidden', 'true');
		promptIcon.innerHTML = state.icons.chat ?? '';
		promptRow.appendChild(promptIcon);

		const textNode = document.createElement('div');
		textNode.className = 'hk-message-text';
		renderMessageTextWithInlineRefs(textNode, message, state.icons, vscode);
		promptRow.appendChild(textNode);

		item.appendChild(promptRow);

		if (message.attachedContext && message.attachedContext.length > 0) {
			item.appendChild(renderUserContextRows(message.attachedContext, state.icons, vscode));
		}

		if (message.references && message.references.length > 0) {
			item.appendChild(renderQuickActionRows(message.references, state.icons, vscode));
		}

		return item;
	}

	/** Appends a single message bubble (user, assistant, or system divider) safely to `#message-list` and scrolls down. */
	function appendMessage(message: UserMessage): void {
		if (emptyState) {
			emptyState.style.display = 'none';
		}

		const existing = findMessageElement(message.id);
		if (existing) {
			return;
		}

		const role = message.role ?? 'user';
		const item = buildMessageElement(message);
		const authBanner = messageListEl.querySelector('.hk-auth-banner');
		if (authBanner) {
			messageListEl.insertBefore(item, authBanner);
		} else {
			messageListEl.insertBefore(item, jumpBottomBtn);
		}
		scrollToBottom(role === 'user');
	}

	/** Replaces all rendered message bubbles in a single-pass `DocumentFragment` insertion. */
	function syncMessages(messages: readonly UserMessage[] | undefined): void {
		const existingItems = messageListEl.querySelectorAll('.hk-message-item');
		existingItems.forEach((node) => node.remove());

		const authBanner = messageListEl.querySelector('.hk-auth-banner');
		if (!messages || messages.length === 0) {
			if (emptyState) {
				emptyState.style.display = authBanner ? 'none' : '';
			}
			return;
		}

		if (emptyState) {
			emptyState.style.display = 'none';
		}

		const fragment = document.createDocumentFragment();
		const seenIds = new Set<string>();
		for (const message of messages) {
			if (seenIds.has(message.id)) {
				continue;
			}
			seenIds.add(message.id);
			fragment.appendChild(buildMessageElement(message));
		}

		if (authBanner) {
			messageListEl.insertBefore(fragment, authBanner);
		} else {
			messageListEl.insertBefore(fragment, jumpBottomBtn);
		}
		scrollToBottom(true);
	}

	/** Creates a live streaming assistant bubble when a harness turn begins. */
	function handleTurnStarted(
		messageId: string,
		turnId: string,
		harnessId: string,
		placeholder?: UserMessage
	): void {
		const message: UserMessage = placeholder ?? {
			id: messageId,
			role: 'assistant',
			text: '',
			timestamp: Date.now(),
			harnessId,
			turnId,
			status: 'streaming',
		};
		appendMessage(message);
		scrollToBottom(true);
	}

	/** Appends a coalesced assistant text chunk to the matching streaming bubble. */
	function appendAssistantTextDelta(messageId: string, delta: string): void {
		const bubble = findMessageElement(messageId);
		if (!bubble) {
			return;
		}
		appendAssistantTurnTextDelta(bubble, delta, state, vscode);
		scheduleScrollToBottom();
	}

	/** Appends reasoning deltas into the matching assistant bubble's thinking accordion. */
	function appendAssistantThoughtDelta(messageId: string, delta: string): void {
		const bubble = findMessageElement(messageId);
		if (!bubble) {
			return;
		}
		appendAssistantTurnThoughtDelta(bubble, delta, state, vscode);
		scheduleScrollToBottom();
	}

	/** Updates the structured plan checklist inside the matching assistant bubble. */
	function updateTurnPlan(
		messageId: string,
		steps: ReadonlyArray<{ title: string; status: string }>
	): void {
		const bubble = findMessageElement(messageId);
		if (!bubble) {
			return;
		}
		updateAssistantTurnPlan(bubble, steps);
		scrollToBottom();
	}

	/** Inserts or updates a live tool call / diff card inside the matching assistant bubble. */
	function updateToolCall(messageId: string, toolCall: ToolCallViewModel): void {
		const bubble = findMessageElement(messageId);
		if (!bubble) {
			return;
		}
		upsertToolCallCard(bubble, toolCall, state, vscode);
		scrollToBottom();
	}

	/** Updates live or late-arriving token/cost usage metrics on the matching assistant bubble. */
	function updateTurnUsage(messageId: string, usage: TurnUsageSnapshot): void {
		const bubble = findMessageElement(messageId);
		if (!bubble) {
			return;
		}
		updateAssistantTurnUsage(bubble, usage, state, vscode);
	}

	/** Removes all message bubbles and orphaned interactive/auth cards before hydrating another conversation. */
	function clearForConversationSwitch(): void {
		messageListEl
			.querySelectorAll('.hk-message-item, .hk-approval-card, .hk-question-card, .hk-auth-banner')
			.forEach((node) => node.remove());
		isPinnedToBottom = true;
		jumpBottomBtn.classList.add('is-hidden');
		if (emptyState) {
			emptyState.style.display = '';
		}
	}

	/** Returns whether `#message-list` is currently anchored to the bottom. */
	function getIsPinnedToBottom(): boolean {
		return isPinnedToBottom;
	}

	/** Restores a previously saved scroll offset or pins to the bottom after thread switch hydration. */
	function restoreScrollPosition(scrollTop: number, pinned: boolean): void {
		isPinnedToBottom = pinned;
		if (pinned) {
			scrollToBottom(true);
		} else {
			messageListEl.scrollTop = Math.max(0, scrollTop);
			updateScrollPinState();
		}
	}

	/** Appends an inline cooperative tool-approval card inside the matching assistant bubble. */
	function showToolApproval(
		messageId: string,
		request: ToolApprovalViewModel,
		conversationId?: string
	): void {
		const target = findMessageElement(messageId) ?? messageListEl;
		const existing = target.querySelector(
			`[data-approval-request-id="${CSS.escape(request.requestId)}"]`
		);
		if (existing) {
			return;
		}
		target.appendChild(renderToolApprovalCard(request, state, vscode, conversationId));
		scrollToBottom();
	}

	/** Appends an inline structured multi-choice question card inside the matching assistant bubble. */
	function showAgentQuestion(
		messageId: string,
		request: AgentQuestionViewModel,
		conversationId?: string
	): void {
		const target = findMessageElement(messageId) ?? messageListEl;
		const existing = target.querySelector(
			`[data-question-request-id="${CSS.escape(request.requestId)}"]`
		);
		if (existing) {
			return;
		}
		target.appendChild(renderAgentQuestionCard(request, state, vscode, conversationId));
		scrollToBottom();
	}

	/** Finalizes a streaming assistant bubble once the turn completes, cancels, or errors. */
	function completeAssistantTurn(
		messageId: string,
		status: ChatMessageStatus,
		finalMessage?: UserMessage,
		errorMessage?: string
	): void {
		const bubble = findMessageElement(messageId);
		if (!bubble) {
			if (finalMessage) {
				appendMessage(finalMessage);
			}
			return;
		}
		finalizeAssistantTurnElement(bubble, status, finalMessage, errorMessage, state, vscode);
		scrollToBottom();
	}

	/** Renders or clears the 1-click `terminal-auth` login banner based on harness state. */
	function syncAuthBanner(snapshot: HarnessStateSnapshot): void {
		const existing = messageListEl.querySelector('.hk-auth-banner');
		if (existing) {
			existing.remove();
		}
		const banner = renderHarnessAuthBanner(snapshot, state, vscode);
		if (banner) {
			if (emptyState) {
				emptyState.style.display = 'none';
			}
			messageListEl.insertBefore(banner, jumpBottomBtn);
			scrollToBottom();
		}
	}

	return {
		appendMessage,
		syncMessages,
		clearForConversationSwitch,
		isPinnedToBottom: getIsPinnedToBottom,
		restoreScrollPosition,
		handleTurnStarted,
		appendAssistantTextDelta,
		appendAssistantThoughtDelta,
		updateTurnPlan,
		updateToolCall,
		updateTurnUsage,
		showToolApproval,
		showAgentQuestion,
		completeAssistantTurn,
		syncAuthBanner,
	};
}
