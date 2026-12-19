import { TOP_BAR_ITEM_IDS } from '../../../../constants';
import { getVsCodeApi } from '../shared/client/vscodeApi';
import { patchWebviewStateSlice, readWebviewState } from '../shared/client/webviewState';
import {
	DEFAULT_CONVERSATION_HISTORY_CONFIG,
	type ConversationHistoryConfig,
	type ConversationHistoryExtensionToWebviewMessage,
	type ConversationHistoryWebviewToExtensionMessage,
} from './config';
import { renderConversationHistory } from './client/listRenderer';
import { createConversationHistoryState } from './client/state';

interface ConversationHistoryBootstrapData {
	config?: ConversationHistoryConfig;
}

declare global {
	interface Window {
		__hkConversationHistoryBootstrap?: ConversationHistoryBootstrapData;
	}
}

(function () {
	const vscode = getVsCodeApi<ConversationHistoryWebviewToExtensionMessage>();
	const bootstrap = window.__hkConversationHistoryBootstrap ?? {};

	const rootEl = document.getElementById('conversation-history-view');
	const countBadgeEl = document.getElementById('history-count-badge');
	const pinnedFilterBtn = document.getElementById(
		'history-pinned-filter-btn'
	) as HTMLButtonElement | null;
	const newChatBtn = document.getElementById('history-new-chat-btn') as HTMLButtonElement | null;
	const closeBtn = document.getElementById('history-close-btn') as HTMLButtonElement | null;
	const attentionBannerEl = document.getElementById('history-attention-banner');
	const listContainerEl = document.getElementById('history-list-container');
	const emptyStateEl = document.getElementById('history-empty-state');
	const undoToastEl = document.getElementById('history-undo-toast');

	if (!rootEl || !listContainerEl) {
		return;
	}

	const savedSlice = readWebviewState(vscode).conversationHistory;
	const state = createConversationHistoryState(
		bootstrap.config ?? DEFAULT_CONVERSATION_HISTORY_CONFIG,
		savedSlice?.pinnedOnly === true
	);

	let undoTimer: ReturnType<typeof setTimeout> | undefined;
	let relativeTimeInterval: ReturnType<typeof setInterval> | undefined;

	const renderElements = {
		countBadgeEl,
		pinnedFilterBtn,
		attentionBannerEl,
		listContainerEl,
		emptyStateEl,
		undoToastEl,
	};

	const callbacks = {
		onSelectConversation: (conversationId: string) => {
			state.confirmDeleteId = null;
			vscode.postMessage({ type: 'switchConversation', conversationId });
		},
		onTogglePin: (conversationId: string, pinned: boolean) => {
			vscode.postMessage({ type: 'togglePinConversation', conversationId, pinned });
		},
		onRequestRename: (conversationId: string) => {
			vscode.postMessage({ type: 'requestRenameConversation', conversationId });
		},
		onDeleteConversation: (conversationId: string, force: boolean) => {
			vscode.postMessage({ type: 'deleteConversation', conversationId, force });
		},
		onRequestConfirmDelete: (conversationId: string | null) => {
			state.confirmDeleteId = conversationId;
			render();
		},
		onUndoDelete: (conversationId: string) => {
			clearUndoToast();
			vscode.postMessage({ type: 'undoDeleteConversation', conversationId });
		},
	};

	function render(): void {
		renderConversationHistory(renderElements, state, callbacks);
	}

	function clearUndoToast(): void {
		if (undoTimer !== undefined) {
			clearTimeout(undoTimer);
			undoTimer = undefined;
		}
		state.undoToast = null;
		render();
	}

	function closeHistoryToChat(): void {
		window.dispatchEvent(new CustomEvent('hk-close-history-request'));
		const promptInput = document.getElementById('prompt-input') as HTMLTextAreaElement | null;
		promptInput?.focus();
	}

	function setHistoryVisible(visible: boolean): void {
		state.isVisible = visible;
		rootEl?.classList.toggle('is-hidden', !visible);
		if (visible) {
			state.confirmDeleteId = null;
			render();
			if (!relativeTimeInterval) {
				relativeTimeInterval = setInterval(() => {
					if (state.isVisible) {
						render();
					}
				}, 60_000);
			}
		} else if (relativeTimeInterval) {
			clearInterval(relativeTimeInterval);
			relativeTimeInterval = undefined;
		}
	}

	pinnedFilterBtn?.addEventListener('click', () => {
		state.pinnedOnly = !state.pinnedOnly;
		patchWebviewStateSlice(vscode, 'conversationHistory', (prev) => ({
			...prev,
			pinnedOnly: state.pinnedOnly,
		}));
		render();
	});

	newChatBtn?.addEventListener('click', () => {
		vscode.postMessage({ type: 'createConversation' });
	});

	closeBtn?.addEventListener('click', () => {
		closeHistoryToChat();
	});

	rootEl.addEventListener('keydown', (event: KeyboardEvent) => {
		if (!state.isVisible) {
			return;
		}
		if (event.key === 'Escape') {
			event.preventDefault();
			if (state.confirmDeleteId) {
				state.confirmDeleteId = null;
				render();
				return;
			}
			closeHistoryToChat();
			return;
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			const buttons = Array.from(
				listContainerEl.querySelectorAll<HTMLButtonElement>('.hk-history-row-main')
			);
			if (buttons.length === 0) {
				return;
			}
			const activeEl = document.activeElement as HTMLElement | null;
			const currentIdx = buttons.findIndex(
				(btn) => btn === activeEl || btn.parentElement?.contains(activeEl)
			);
			const nextIdx =
				event.key === 'ArrowDown'
					? currentIdx < 0
						? 0
						: (currentIdx + 1) % buttons.length
					: currentIdx <= 0
						? buttons.length - 1
						: currentIdx - 1;
			event.preventDefault();
			buttons[nextIdx].focus();
		}
	});

	window.addEventListener('hk-topbar-tab-change', (event: Event) => {
		const customEvent = event as CustomEvent<{ actionId?: string }>;
		setHistoryVisible(customEvent.detail?.actionId === TOP_BAR_ITEM_IDS.HISTORY);
	});

	window.addEventListener(
		'message',
		(event: MessageEvent<ConversationHistoryExtensionToWebviewMessage>) => {
			const data = event.data;
			if (!data || typeof data.type !== 'string') {
				return;
			}
			switch (data.type) {
				case 'conversationListSync': {
					state.conversations = [...data.conversations];
					state.activeConversationId = data.activeConversationId;
					state.background = data.background;
					render();
					break;
				}
				case 'conversationStatusUpdate': {
					state.background = data.background;
					const idx = state.conversations.findIndex((c) => c.id === data.conversation.id);
					if (idx >= 0) {
						state.conversations[idx] = data.conversation;
					} else {
						state.conversations.unshift(data.conversation);
					}
					render();
					break;
				}
				case 'conversationRenamed': {
					const target = state.conversations.find((c) => c.id === data.conversationId);
					if (target) {
						target.title = data.title;
						target.titleSource = data.titleSource;
						render();
					}
					break;
				}
				case 'conversationDeleted': {
					state.conversations = state.conversations.filter(
						(c) => c.id !== data.conversationId
					);
					if (state.confirmDeleteId === data.conversationId) {
						state.confirmDeleteId = null;
					}
					if (data.canUndo) {
						if (undoTimer !== undefined) {
							clearTimeout(undoTimer);
						}
						const timeoutMs = data.undoTimeoutMs ?? 5000;
						state.undoToast = {
							conversationId: data.conversationId,
							title: data.title,
							expiresAt: Date.now() + timeoutMs,
						};
						undoTimer = setTimeout(() => {
							undoTimer = undefined;
							state.undoToast = null;
							render();
						}, timeoutMs);
					}
					render();
					break;
				}
				default:
					break;
			}
		}
	);
})();
