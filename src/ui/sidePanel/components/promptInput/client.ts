import { TOP_BAR_ITEM_IDS, UI_TEXT } from '../../../../constants';
import type { SelectedLineChunk } from '../../../../stateStore/lineStore';
import type { PromptOptionValue, UserMessage } from '../../../../stateStore/messageStore';
import type {
	ExtensionToWebviewMessage,
	PromptInputConfig,
	PromptOptionItem,
	WebviewToExtensionMessage,
} from './config';

interface VsCodeWebviewApi<TMessage = unknown> {
	postMessage(message: TMessage): void;
}

interface PromptInputBootstrapData {
	config?: PromptInputConfig;
	icons?: Record<string, string>;
}

declare function acquireVsCodeApi<TMessage = unknown>(): VsCodeWebviewApi<TMessage>;

declare global {
	interface Window {
		__hkVsCodeApi?: VsCodeWebviewApi<unknown>;
		__hkPromptInputBootstrap?: PromptInputBootstrapData;
	}
}

(function () {
	const vscode = (window.__hkVsCodeApi ||
		(window.__hkVsCodeApi = acquireVsCodeApi())) as VsCodeWebviewApi<WebviewToExtensionMessage>;
	const bootstrap = window.__hkPromptInputBootstrap ?? {};
	const chatViewEl = document.getElementById('chat-view');
	const bookmarksViewEl = document.getElementById('bookmarks-view');
	const bookmarksListEl = document.getElementById('bookmarks-list');
	const bookmarksEmptyStateEl = document.getElementById('bookmarks-empty-state');
	const bookmarksCountEl = document.getElementById('bookmarks-count');
	const clearBookmarksBtn = document.getElementById('clear-bookmarks-btn') as HTMLButtonElement | null;
	const chatSelectionChipsEl = document.getElementById('chat-selection-chips');
	const messageList = document.getElementById('message-list');
	const emptyState = document.getElementById('empty-state');
	const promptForm = document.getElementById('prompt-form') as HTMLFormElement | null;
	const promptInput = document.getElementById('prompt-input') as HTMLTextAreaElement | null;
	const sendButton = document.getElementById('send-button') as HTMLButtonElement | null;
	const hintBar = document.getElementById('hint-bar');
	const hintTextEl = document.getElementById('hint-text');
	const hintShortcutEl = document.getElementById('hint-shortcut');
	const topOptionsEl = document.getElementById('top-options');
	const footerLeftEl = document.getElementById('footer-left-options');
	const footerRightEl = document.getElementById('footer-right-actions');

	if (!messageList || !promptForm || !promptInput || !sendButton) {
		return;
	}

	const messageListEl = messageList;
	const promptInputEl = promptInput;
	const sendButtonEl = sendButton;

	let currentConfig: PromptInputConfig = bootstrap.config ?? {
		placeholder: UI_TEXT.DEFAULT_PLACEHOLDER,
		topOptions: [],
		footerLeftOptions: [],
		footerRightActions: [],
	};
	const icons: Record<string, string> = bootstrap.icons ?? {};
	const optionValues: Record<string, PromptOptionValue> = {};

	/** Returns a flattened list of all configured option items across every composer slot. */
	function getAllOptions(config: PromptInputConfig): PromptOptionItem[] {
		return [
			...(config.topOptions ?? []),
			...(config.footerLeftOptions ?? []),
			...(config.footerRightActions ?? []),
		];
	}

	/** Populates the local option state map from enabled items with initial values. */
	function seedOptionValues(config: PromptInputConfig): void {
		for (const item of getAllOptions(config)) {
			if (item.enabled === false) {
				continue;
			}
			if (item.value !== undefined) {
				optionValues[item.id] = item.value;
			}
		}
	}

	/** Finds an option item in the active configuration by its ID. */
	function findOptionById(optionId: string): PromptOptionItem | undefined {
		return getAllOptions(currentConfig).find((item) => item.id === optionId);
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

		const currentVal = optionValues[item.id] !== undefined ? optionValues[item.id] : item.value;
		const iconMarkup = item.icon && icons[item.icon] ? icons[item.icon] : '';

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
			btn.insertAdjacentHTML('beforeend', icons.chevron || '');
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
		currentConfig = config;
		seedOptionValues(config);
		promptInputEl.placeholder = config.placeholder || UI_TEXT.DEFAULT_PLACEHOLDER;

		if (hintBar && hintTextEl && hintShortcutEl) {
			if (config.headerHint) {
				hintBar.classList.remove('is-hidden');
				hintTextEl.textContent = config.headerHint.text || '';
				hintShortcutEl.textContent = config.headerHint.shortcut || '';
			} else {
				hintBar.classList.add('is-hidden');
			}
		}

		renderSlot(topOptionsEl, config.topOptions);
		renderSlot(footerLeftEl, config.footerLeftOptions);
		renderSlot(footerRightEl, config.footerRightActions);
	}

	/** Disables the Send button when the textarea is empty or whitespace-only. */
	function updateSendButtonState(): void {
		sendButtonEl.disabled = promptInputEl.value.trim().length === 0;
	}

	/** Grows or shrinks the prompt textarea to fit its content up to 160px. */
	function autoResizeTextarea(): void {
		promptInputEl.style.height = 'auto';
		promptInputEl.style.height = Math.min(promptInputEl.scrollHeight, 160) + 'px';
	}

	/** Extracts the filename portion from a full OS file path. */
	function getFileBaseName(filePath: string): string {
		const parts = filePath.split(/[/\\]/);
		return parts[parts.length - 1] || filePath;
	}

	/** Formats a 1-based inclusive line range for display in chips and bookmark badges. */
	function formatLineRange(startLine: number, endLine: number): string {
		return startLine === endLine ? `L${startLine}` : `L${startLine}-${endLine}`;
	}

	/** Switches between the Chat view and Bookmarks view based on the active top bar tab. */
	function setActivePanelView(actionId: string): void {
		const showBookmarks = actionId === TOP_BAR_ITEM_IDS.BOOKMARKS;
		chatViewEl?.classList.toggle('is-hidden', showBookmarks);
		bookmarksViewEl?.classList.toggle('is-hidden', !showBookmarks);
	}

	/** Renders pending editor selection chips above the prompt composer controls. */
	function renderChatSelections(selections: readonly SelectedLineChunk[] | undefined): void {
		if (!chatSelectionChipsEl) {
			return;
		}
		chatSelectionChipsEl.replaceChildren();
		for (const chunk of selections ?? []) {
			const chip = document.createElement('span');
			chip.className = 'hk-selection-chip';
			chip.dataset.chunkId = chunk.id;
			chip.title = `${chunk.fileName} (${formatLineRange(chunk.startLine, chunk.endLine)})`;

			const openBtn = document.createElement('button');
			openBtn.type = 'button';
			openBtn.className = 'hk-selection-chip-open';
			openBtn.addEventListener('click', () => {
				vscode.postMessage({
					type: 'openSelection',
					fileName: chunk.fileName,
					startLine: chunk.startLine,
					endLine: chunk.endLine,
				});
			});

			const labelSpan = document.createElement('span');
			labelSpan.className = 'hk-selection-chip-label';
			labelSpan.textContent = `${getFileBaseName(chunk.fileName)}:${formatLineRange(chunk.startLine, chunk.endLine)}`;
			openBtn.appendChild(labelSpan);

			const removeBtn = document.createElement('button');
			removeBtn.type = 'button';
			removeBtn.className = 'hk-selection-chip-remove';
			removeBtn.title = UI_TEXT.SELECTION_REMOVE_TOOLTIP;
			removeBtn.setAttribute('aria-label', UI_TEXT.SELECTION_REMOVE_TOOLTIP);
			removeBtn.textContent = '×';
			removeBtn.addEventListener('click', () => {
				vscode.postMessage({
					type: 'removeChatSelection',
					chunkId: chunk.id,
				});
			});

			chip.appendChild(openBtn);
			chip.appendChild(removeBtn);
			chatSelectionChipsEl.appendChild(chip);
		}
	}

	/** Renders bookmarked editor line chunks inside the Bookmarks view. */
	function renderBookmarks(bookmarks: readonly SelectedLineChunk[] | undefined): void {
		if (!bookmarksListEl) {
			return;
		}
		const items = bookmarks ?? [];
		const existingCards = bookmarksListEl.querySelectorAll('.hk-bookmark-card');
		existingCards.forEach((node) => node.remove());

		if (bookmarksCountEl) {
			bookmarksCountEl.textContent = String(items.length);
		}
		if (clearBookmarksBtn) {
			clearBookmarksBtn.classList.toggle('is-hidden', items.length === 0);
		}

		if (items.length === 0) {
			if (bookmarksEmptyStateEl) {
				bookmarksEmptyStateEl.style.display = '';
			}
			return;
		}

		if (bookmarksEmptyStateEl) {
			bookmarksEmptyStateEl.style.display = 'none';
		}

		for (const chunk of items) {
			const card = document.createElement('article');
			card.className = 'hk-bookmark-card';
			card.dataset.chunkId = chunk.id;

			const header = document.createElement('div');
			header.className = 'hk-bookmark-card-header';

			const openBtn = document.createElement('button');
			openBtn.type = 'button';
			openBtn.className = 'hk-bookmark-open-btn';
			openBtn.title = `Open ${chunk.fileName} (${formatLineRange(chunk.startLine, chunk.endLine)})`;
			openBtn.addEventListener('click', () => {
				vscode.postMessage({
					type: 'openSelection',
					fileName: chunk.fileName,
					startLine: chunk.startLine,
					endLine: chunk.endLine,
				});
			});

			const fileSpan = document.createElement('span');
			fileSpan.className = 'hk-bookmark-file';
			fileSpan.textContent = getFileBaseName(chunk.fileName);

			const rangeBadge = document.createElement('span');
			rangeBadge.className = 'hk-bookmark-lines-badge';
			rangeBadge.textContent = formatLineRange(chunk.startLine, chunk.endLine);

			openBtn.appendChild(fileSpan);
			openBtn.appendChild(rangeBadge);

			const actions = document.createElement('div');
			actions.className = 'hk-bookmark-actions';

			const toChatBtn = document.createElement('button');
			toChatBtn.type = 'button';
			toChatBtn.className = 'hk-bookmark-action-btn';
			toChatBtn.title = UI_TEXT.BOOKMARK_ADD_TO_CHAT_TOOLTIP;
			toChatBtn.textContent = UI_TEXT.BOOKMARK_ADD_TO_CHAT_LABEL;
			toChatBtn.addEventListener('click', () => {
				vscode.postMessage({
					type: 'addBookmarkToChat',
					chunkId: chunk.id,
				});
			});

			const removeBtn = document.createElement('button');
			removeBtn.type = 'button';
			removeBtn.className = 'hk-selection-chip-remove';
			removeBtn.title = UI_TEXT.BOOKMARK_REMOVE_TOOLTIP;
			removeBtn.setAttribute('aria-label', UI_TEXT.BOOKMARK_REMOVE_TOOLTIP);
			removeBtn.textContent = '×';
			removeBtn.addEventListener('click', () => {
				vscode.postMessage({
					type: 'removeBookmark',
					chunkId: chunk.id,
				});
			});

			actions.appendChild(toChatBtn);
			actions.appendChild(removeBtn);

			header.appendChild(openBtn);
			header.appendChild(actions);

			const codeEl = document.createElement('pre');
			codeEl.className = 'hk-bookmark-code';
			codeEl.textContent = chunk.lines.join('\n');

			card.appendChild(header);
			card.appendChild(codeEl);
			bookmarksListEl.appendChild(card);
		}
	}

	/** Appends a user message bubble safely via `textContent` and scrolls to the bottom. */
	function appendMessageElement(message: UserMessage): void {
		if (emptyState) {
			emptyState.style.display = 'none';
		}
		const item = document.createElement('div');
		item.className = 'hk-message-item';
		item.dataset.messageId = message.id;

		if (message.attachedSelections && message.attachedSelections.length > 0) {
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
		textNode.textContent = message.text;
		item.appendChild(textNode);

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
			appendMessageElement(message);
		}
	}

	/** Submits trimmed prompt text and selected option values to the extension host. */
	function submitPrompt(): void {
		const text = promptInputEl.value.trim();
		if (!text) {
			return;
		}
		vscode.postMessage({
			type: 'sendMessage',
			text,
			selectedOptions: { ...optionValues },
		});
		promptInputEl.value = '';
		autoResizeTextarea();
		updateSendButtonState();
		promptInputEl.focus();
	}

	/** Handles delegated clicks on composer option buttons, updates local state, and notifies the host. */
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
		const option = findOptionById(optionId);
		if (!option) {
			return;
		}

		let nextValue: PromptOptionValue | undefined = optionValues[optionId];

		if (option.variant === 'dropdown' && Array.isArray(option.choices) && option.choices.length > 0) {
			const currentIndex = typeof nextValue === 'string' ? option.choices.indexOf(nextValue) : -1;
			nextValue = option.choices[(currentIndex + 1) % option.choices.length];
			optionValues[optionId] = nextValue;
			const labelSpan = button.querySelector('.hk-option-label');
			if (labelSpan) {
				labelSpan.textContent = nextValue;
			}
		} else if (typeof option.value === 'boolean') {
			nextValue = !(optionValues[optionId] === true);
			optionValues[optionId] = nextValue;
			button.classList.toggle('is-active', nextValue);
		}

		vscode.postMessage({
			type: 'optionAction',
			optionId,
			value: nextValue,
		});
	}

	seedOptionValues(currentConfig);

	promptForm.addEventListener('submit', (event: SubmitEvent) => {
		event.preventDefault();
		submitPrompt();
	});

	promptForm.addEventListener('click', handleOptionClick);

	promptInputEl.addEventListener('input', () => {
		autoResizeTextarea();
		updateSendButtonState();
	});

	promptInputEl.addEventListener('keydown', (event: KeyboardEvent) => {
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			submitPrompt();
		}
	});

	clearBookmarksBtn?.addEventListener('click', () => {
		vscode.postMessage({ type: 'clearBookmarks' });
	});

	window.addEventListener('hk-topbar-tab-change', (event: Event) => {
		const customEvent = event as CustomEvent<{ actionId?: string }>;
		if (customEvent.detail?.actionId) {
			setActivePanelView(customEvent.detail.actionId);
		}
	});

	window.addEventListener('message', (event: MessageEvent<ExtensionToWebviewMessage>) => {
		const data = event.data;
		if (!data || typeof data.type !== 'string') {
			return;
		}
		if (data.type === 'syncMessages') {
			syncMessages(data.messages);
		} else if (data.type === 'messageAdded' && data.message) {
			appendMessageElement(data.message);
		} else if (data.type === 'updateConfig' && data.config) {
			applyConfig(data.config);
		} else if (data.type === 'syncChatSelections') {
			renderChatSelections(data.selections);
		} else if (data.type === 'syncBookmarks') {
			renderBookmarks(data.bookmarks);
		}
	});

	updateSendButtonState();
	vscode.postMessage({ type: 'ready' });
})();
