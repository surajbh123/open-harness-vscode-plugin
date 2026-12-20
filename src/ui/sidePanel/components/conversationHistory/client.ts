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

const SEARCH_DEBOUNCE_MS = 140;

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
	const searchInput = document.getElementById(
		'history-search-input'
	) as HTMLInputElement | null;
	const searchClearBtn = document.getElementById(
		'history-search-clear-btn'
	) as HTMLButtonElement | null;
	const searchLiveCountEl = document.getElementById('history-search-live-count');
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
	let searchDebounceTimer: ReturnType<typeof setTimeout> | undefined;
	let relativeTimeInterval: ReturnType<typeof setInterval> | undefined;

	const renderElements = {
		countBadgeEl,
		pinnedFilterBtn,
		searchClearBtn,
		searchLiveCountEl,
		attentionBannerEl,
		listContainerEl,
		emptyStateEl,
		undoToastEl,
	};

	/** Dispatches a monotonic `searchConversations` IPC request to the extension host. */
	function dispatchSearchNow(): void {
		if (searchDebounceTimer !== undefined) {
			clearTimeout(searchDebounceTimer);
			searchDebounceTimer = undefined;
		}
		const trimmed = state.searchQuery.trim();
		state.searchRequestId += 1;
		if (!trimmed) {
			state.isSearchActive = false;
			state.searchHits = [];
			state.searchTotalMatches = 0;
			render();
			return;
		}
		state.isSearchActive = true;
		vscode.postMessage({
			type: 'searchConversations',
			requestId: state.searchRequestId,
			query: trimmed,
			filters: {
				pinnedOnly: state.pinnedOnly,
			},
		});
	}

	/** Schedules a debounced search (140 ms) or clears immediately when empty. */
	function scheduleSearch(immediate = false): void {
		if (searchDebounceTimer !== undefined) {
			clearTimeout(searchDebounceTimer);
			searchDebounceTimer = undefined;
		}
		if (immediate || !state.searchQuery.trim()) {
			dispatchSearchNow();
			return;
		}
		searchDebounceTimer = setTimeout(() => {
			searchDebounceTimer = undefined;
			dispatchSearchNow();
		}, SEARCH_DEBOUNCE_MS);
	}

	/** Clears search query and restores default grouped History list. */
	function clearSearch(focusInput = true): void {
		state.searchQuery = '';
		if (searchInput) {
			searchInput.value = '';
		}
		dispatchSearchNow();
		if (focusInput) {
			searchInput?.focus();
		}
	}

	/** Restores keyboard focus to a conversation row button by ID. */
	function focusRowButton(conversationId: string): void {
		const rowBtn = listContainerEl?.querySelector<HTMLButtonElement>(
			`.hk-history-row[data-conversation-id="${CSS.escape(conversationId)}"] .hk-history-row-main`
		);
		rowBtn?.focus();
	}

	const callbacks = {
		onSelectConversation: (conversationId: string) => {
			state.confirmDeleteId = null;
			state.renamingConversationId = null;
			vscode.postMessage({ type: 'switchConversation', conversationId });
		},
		onTogglePin: (conversationId: string, pinned: boolean) => {
			vscode.postMessage({ type: 'togglePinConversation', conversationId, pinned });
		},
		onStartInlineRename: (conversationId: string) => {
			state.confirmDeleteId = null;
			state.renamingConversationId = conversationId;
			state.inlineRenameError = null;
			render();
		},
		onCommitInlineRename: (conversationId: string, newTitle: string) => {
			state.renamingConversationId = null;
			state.inlineRenameError = null;
			vscode.postMessage({ type: 'renameConversation', conversationId, title: newTitle });
			render();
			focusRowButton(conversationId);
		},
		onCancelInlineRename: (conversationId: string, restoreFocus: boolean) => {
			state.renamingConversationId = null;
			state.inlineRenameError = null;
			render();
			if (restoreFocus) {
				focusRowButton(conversationId);
			}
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
		onClearSearch: () => {
			clearSearch(true);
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
		if (searchDebounceTimer !== undefined) {
			clearTimeout(searchDebounceTimer);
			searchDebounceTimer = undefined;
		}
		state.renamingConversationId = null;
		window.dispatchEvent(new CustomEvent('hk-close-history-request'));
		const promptInput = document.getElementById('prompt-input') as HTMLTextAreaElement | null;
		promptInput?.focus();
	}

	function setHistoryVisible(visible: boolean): void {
		state.isVisible = visible;
		rootEl?.classList.toggle('is-hidden', !visible);
		if (visible) {
			state.confirmDeleteId = null;
			state.renamingConversationId = null;
			render();
			if (state.isSearchActive) {
				dispatchSearchNow();
			}
			if (!relativeTimeInterval) {
				relativeTimeInterval = setInterval(() => {
					if (state.isVisible) {
						render();
					}
				}, 60_000);
			}
		} else {
			if (searchDebounceTimer !== undefined) {
				clearTimeout(searchDebounceTimer);
				searchDebounceTimer = undefined;
			}
			if (relativeTimeInterval) {
				clearInterval(relativeTimeInterval);
				relativeTimeInterval = undefined;
			}
		}
	}

	searchInput?.addEventListener('input', () => {
		state.searchQuery = searchInput.value;
		if (searchClearBtn) {
			searchClearBtn.classList.toggle('is-hidden', state.searchQuery.length === 0);
		}
		scheduleSearch(false);
	});

	searchInput?.addEventListener('keydown', (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			const firstBtn = listContainerEl.querySelector<HTMLButtonElement>('.hk-history-row-main');
			if (firstBtn) {
				event.preventDefault();
				firstBtn.click();
			}
		}
	});

	searchClearBtn?.addEventListener('click', () => {
		clearSearch(true);
	});

	pinnedFilterBtn?.addEventListener('click', () => {
		state.pinnedOnly = !state.pinnedOnly;
		patchWebviewStateSlice(vscode, 'conversationHistory', (prev) => ({
			...prev,
			pinnedOnly: state.pinnedOnly,
		}));
		if (state.isSearchActive) {
			dispatchSearchNow();
		} else {
			render();
		}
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
		if (state.renamingConversationId) {
			return;
		}
		if (event.key === 'Escape') {
			event.preventDefault();
			if (state.confirmDeleteId) {
				state.confirmDeleteId = null;
				render();
				return;
			}
			if (state.searchQuery.length > 0 || state.isSearchActive) {
				clearSearch(true);
				return;
			}
			closeHistoryToChat();
			return;
		}
		if (event.key === 'F2') {
			const activeEl = document.activeElement as HTMLElement | null;
			const rowEl = activeEl?.closest<HTMLElement>('.hk-history-row');
			const convId = rowEl?.dataset.conversationId;
			if (convId) {
				event.preventDefault();
				callbacks.onStartInlineRename(convId);
				return;
			}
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
					if (state.isVisible && state.isSearchActive) {
						dispatchSearchNow();
					} else {
						render();
					}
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
					}
					const hit = state.searchHits.find((h) => h.conversationId === data.conversationId);
					if (hit) {
						hit.title = data.title;
						hit.titleSource = data.titleSource;
					}
					if (state.renamingConversationId === data.conversationId) {
						state.renamingConversationId = null;
					}
					render();
					break;
				}
				case 'conversationSearchResults': {
					if (data.requestId !== state.searchRequestId) {
						return;
					}
					state.searchHits = [...data.hits];
					state.searchTotalMatches = data.totalMatches;
					state.isSearchActive = data.query.trim().length > 0;
					render();
					break;
				}
				case 'focusHistorySearch': {
					if (searchInput) {
						if (typeof data.initialQuery === 'string') {
							searchInput.value = data.initialQuery;
							state.searchQuery = data.initialQuery;
							scheduleSearch(true);
						}
						searchInput.focus();
						searchInput.select();
					}
					break;
				}
				case 'conversationDeleted': {
					state.conversations = state.conversations.filter(
						(c) => c.id !== data.conversationId
					);
					state.searchHits = state.searchHits.filter(
						(h) => h.conversationId !== data.conversationId
					);
					if (state.confirmDeleteId === data.conversationId) {
						state.confirmDeleteId = null;
					}
					if (state.renamingConversationId === data.conversationId) {
						state.renamingConversationId = null;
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
