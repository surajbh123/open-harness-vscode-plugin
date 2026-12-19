import { UI_TEXT } from '../../../../../constants';
import type { ConversationSummaryView } from '../config';
import { CONVERSATION_HISTORY_ICONS } from '../icons';
import {
	formatRelativeTime,
	groupConversations,
	type ConversationHistoryState,
} from './state';

/** Callbacks invoked by user interactions on rendered Conversation History items. */
export interface HistoryRendererCallbacks {
	onSelectConversation: (conversationId: string) => void;
	onTogglePin: (conversationId: string, pinned: boolean) => void;
	onRequestRename: (conversationId: string) => void;
	onDeleteConversation: (conversationId: string, force: boolean) => void;
	onRequestConfirmDelete: (conversationId: string | null) => void;
	onUndoDelete: (conversationId: string) => void;
}

/** Returns `true` when a thread is actively streaming or blocked on a user interaction. */
function isBusyConversation(conv: ConversationSummaryView): boolean {
	return (
		conv.activityStatus === 'streaming' ||
		conv.activityStatus === 'connecting' ||
		conv.activityStatus === 'awaiting_approval' ||
		conv.activityStatus === 'awaiting_question'
	);
}

/** Formats the compact secondary metadata line for a conversation card. */
function buildMetaText(conv: ConversationSummaryView): string {
	const parts: string[] = [];
	if (conv.harnessDisplayName) {
		parts.push(conv.harnessDisplayName);
	}
	if (conv.activityStatus === 'awaiting_approval') {
		parts.push('Approval needed');
	} else if (conv.activityStatus === 'awaiting_question') {
		parts.push('Input needed');
	} else if (conv.activityStatus === 'streaming' || conv.activityStatus === 'connecting') {
		parts.push('Generating…');
	} else if (conv.modelId) {
		parts.push(conv.modelId);
	}

	if (conv.messageCount === 0) {
		parts.push('Draft');
	} else if (conv.messageCount === 1) {
		parts.push('1 msg');
	} else {
		parts.push(`${conv.messageCount} msgs`);
	}
	return parts.join(' · ');
}

/** Builds an accessible WAI-ARIA `role="listitem"` card with a primary row button and sibling action controls. */
function buildConversationRow(
	conv: ConversationSummaryView,
	state: ConversationHistoryState,
	callbacks: HistoryRendererCallbacks
): HTMLDivElement {
	const row = document.createElement('div');
	row.className = 'hk-history-row' + (conv.isActive ? ' is-active' : '');
	row.setAttribute('role', 'listitem');
	row.dataset.conversationId = conv.id;

	const mainBtn = document.createElement('button');
	mainBtn.type = 'button';
	mainBtn.className = 'hk-history-row-main';
	mainBtn.setAttribute('aria-current', conv.isActive ? 'true' : 'false');
	mainBtn.title = conv.title;
	mainBtn.addEventListener('click', () => {
		callbacks.onSelectConversation(conv.id);
	});

	const topLine = document.createElement('div');
	topLine.className = 'hk-history-row-top';

	// Status glyph (attention > streaming > unread > error)
	if (
		conv.activityStatus === 'awaiting_approval' ||
		conv.activityStatus === 'awaiting_question'
	) {
		const glyph = document.createElement('span');
		glyph.className = 'hk-history-status-icon hk-history-status-icon--attention';
		glyph.setAttribute('aria-label', 'Needs attention');
		glyph.innerHTML = CONVERSATION_HISTORY_ICONS.alert;
		topLine.appendChild(glyph);
	} else if (conv.activityStatus === 'streaming' || conv.activityStatus === 'connecting') {
		const dot = document.createElement('span');
		dot.className = 'hk-history-status-dot hk-history-status-dot--streaming';
		dot.setAttribute('aria-label', 'Generating');
		topLine.appendChild(dot);
	} else if (conv.unreadCompletion) {
		const dot = document.createElement('span');
		dot.className = 'hk-history-status-dot hk-history-status-dot--unread';
		dot.setAttribute('aria-label', 'Unread completion');
		topLine.appendChild(dot);
	} else if (conv.activityStatus === 'error') {
		const dot = document.createElement('span');
		dot.className = 'hk-history-status-dot hk-history-status-dot--error';
		dot.setAttribute('aria-label', 'Error');
		topLine.appendChild(dot);
	}

	if (conv.pinned) {
		const pinGlyph = document.createElement('span');
		pinGlyph.className = 'hk-history-pin-indicator';
		pinGlyph.setAttribute('aria-hidden', 'true');
		pinGlyph.innerHTML = CONVERSATION_HISTORY_ICONS.pin;
		topLine.appendChild(pinGlyph);
	}

	const titleEl = document.createElement('span');
	titleEl.className = 'hk-history-row-title';
	titleEl.textContent = conv.title;
	topLine.appendChild(titleEl);

	const timeEl = document.createElement('span');
	timeEl.className = 'hk-history-row-time';
	timeEl.textContent = formatRelativeTime(conv.updatedAt);
	topLine.appendChild(timeEl);

	const bottomLine = document.createElement('div');
	bottomLine.className = 'hk-history-row-meta';
	bottomLine.textContent = buildMetaText(conv);

	mainBtn.appendChild(topLine);
	mainBtn.appendChild(bottomLine);
	row.appendChild(mainBtn);

	// Sibling action buttons (WAI-ARIA compliant — never nested inside mainBtn).
	const actions = document.createElement('div');
	actions.className = 'hk-history-row-actions';

	if (state.confirmDeleteId === conv.id) {
		const confirmBtn = document.createElement('button');
		confirmBtn.type = 'button';
		confirmBtn.className = 'hk-history-confirm-delete-btn';
		confirmBtn.textContent = UI_TEXT.HISTORY_CONFIRM_STOP_DELETE;
		confirmBtn.addEventListener('click', (event) => {
			event.stopPropagation();
			callbacks.onRequestConfirmDelete(null);
			callbacks.onDeleteConversation(conv.id, true);
		});

		const cancelBtn = document.createElement('button');
		cancelBtn.type = 'button';
		cancelBtn.className = 'hk-history-row-action-btn';
		cancelBtn.title = 'Cancel';
		cancelBtn.setAttribute('aria-label', 'Cancel delete');
		cancelBtn.innerHTML = CONVERSATION_HISTORY_ICONS.close;
		cancelBtn.addEventListener('click', (event) => {
			event.stopPropagation();
			callbacks.onRequestConfirmDelete(null);
		});

		actions.classList.add('is-pinned-visible');
		actions.appendChild(confirmBtn);
		actions.appendChild(cancelBtn);
	} else {
		const renameBtn = document.createElement('button');
		renameBtn.type = 'button';
		renameBtn.className = 'hk-history-row-action-btn';
		renameBtn.dataset.action = 'rename';
		renameBtn.title = UI_TEXT.HISTORY_RENAME_TOOLTIP;
		renameBtn.setAttribute('aria-label', `${UI_TEXT.HISTORY_RENAME_TOOLTIP} ${conv.title}`);
		renameBtn.innerHTML = CONVERSATION_HISTORY_ICONS.edit;
		renameBtn.addEventListener('click', (event) => {
			event.stopPropagation();
			callbacks.onRequestRename(conv.id);
		});

		const pinBtn = document.createElement('button');
		pinBtn.type = 'button';
		pinBtn.className = 'hk-history-row-action-btn' + (conv.pinned ? ' is-active' : '');
		pinBtn.dataset.action = 'pin';
		const pinLabel = conv.pinned ? UI_TEXT.HISTORY_UNPIN_TOOLTIP : UI_TEXT.HISTORY_PIN_TOOLTIP;
		pinBtn.title = pinLabel;
		pinBtn.setAttribute('aria-label', `${pinLabel} ${conv.title}`);
		pinBtn.innerHTML = CONVERSATION_HISTORY_ICONS.pin;
		pinBtn.addEventListener('click', (event) => {
			event.stopPropagation();
			callbacks.onTogglePin(conv.id, !conv.pinned);
		});

		const deleteBtn = document.createElement('button');
		deleteBtn.type = 'button';
		deleteBtn.className = 'hk-history-row-action-btn hk-history-row-action-btn--danger';
		deleteBtn.dataset.action = 'delete';
		deleteBtn.title = UI_TEXT.HISTORY_DELETE_TOOLTIP;
		deleteBtn.setAttribute('aria-label', `${UI_TEXT.HISTORY_DELETE_TOOLTIP} ${conv.title}`);
		deleteBtn.innerHTML = CONVERSATION_HISTORY_ICONS.trash;
		deleteBtn.addEventListener('click', (event) => {
			event.stopPropagation();
			if (isBusyConversation(conv)) {
				callbacks.onRequestConfirmDelete(conv.id);
			} else {
				callbacks.onDeleteConversation(conv.id, false);
			}
		});

		actions.appendChild(renameBtn);
		actions.appendChild(pinBtn);
		actions.appendChild(deleteBtn);
	}

	row.appendChild(actions);
	return row;
}

/** Renders the attention banner, grouped conversation list, empty state, and undo toast. */
export function renderConversationHistory(
	elements: {
		countBadgeEl: HTMLElement | null;
		pinnedFilterBtn: HTMLButtonElement | null;
		attentionBannerEl: HTMLElement | null;
		listContainerEl: HTMLElement | null;
		emptyStateEl: HTMLElement | null;
		undoToastEl: HTMLElement | null;
	},
	state: ConversationHistoryState,
	callbacks: HistoryRendererCallbacks
): void {
	if (elements.countBadgeEl) {
		elements.countBadgeEl.textContent = String(state.conversations.length);
	}
	if (elements.pinnedFilterBtn) {
		elements.pinnedFilterBtn.classList.toggle('is-active', state.pinnedOnly);
		elements.pinnedFilterBtn.setAttribute('aria-pressed', state.pinnedOnly ? 'true' : 'false');
	}

	// Render attention banner when background threads need approval or user input.
	if (elements.attentionBannerEl) {
		const attentionThreads = state.background.attentionThreads;
		if (attentionThreads.length === 0) {
			elements.attentionBannerEl.classList.add('is-hidden');
			elements.attentionBannerEl.replaceChildren();
		} else {
			elements.attentionBannerEl.classList.remove('is-hidden');
			elements.attentionBannerEl.replaceChildren();
			const first = attentionThreads[0];

			const icon = document.createElement('span');
			icon.className = 'hk-history-attention-icon';
			icon.innerHTML = CONVERSATION_HISTORY_ICONS.alert;

			const text = document.createElement('span');
			text.className = 'hk-history-attention-text';
			const countPrefix =
				attentionThreads.length === 1
					? '1 thread needs input:'
					: `${attentionThreads.length} threads need input:`;
			text.textContent = `${countPrefix} "${first.title}"`;

			const goBtn = document.createElement('button');
			goBtn.type = 'button';
			goBtn.className = 'hk-history-attention-go';
			goBtn.textContent = 'Go';
			goBtn.addEventListener('click', () => {
				callbacks.onSelectConversation(first.id);
			});

			elements.attentionBannerEl.appendChild(icon);
			elements.attentionBannerEl.appendChild(text);
			elements.attentionBannerEl.appendChild(goBtn);
		}
	}

	// Render grouped conversation cards.
	if (elements.listContainerEl) {
		const groups = groupConversations(state.conversations, state.pinnedOnly);
		const fragment = document.createDocumentFragment();

		for (const group of groups) {
			const section = document.createElement('div');
			section.className = 'hk-history-group';

			const label = document.createElement('div');
			label.className = 'hk-history-group-label';
			label.textContent = group.label;
			section.appendChild(label);

			const listEl = document.createElement('div');
			listEl.className = 'hk-history-group-list';
			listEl.setAttribute('role', 'list');
			listEl.setAttribute('aria-label', group.label);

			for (const conv of group.items) {
				listEl.appendChild(buildConversationRow(conv, state, callbacks));
			}

			section.appendChild(listEl);
			fragment.appendChild(section);
		}

		elements.listContainerEl.replaceChildren(fragment);

		if (elements.emptyStateEl) {
			const isEmpty = groups.length === 0;
			elements.emptyStateEl.classList.toggle('is-hidden', !isEmpty);
			elements.emptyStateEl.textContent = state.pinnedOnly
				? state.config.emptyPinnedText
				: state.config.emptyText;
		}
	}

	// Render 5-second non-blocking soft-delete Undo toast.
	if (elements.undoToastEl) {
		if (!state.undoToast) {
			elements.undoToastEl.classList.add('is-hidden');
			elements.undoToastEl.replaceChildren();
		} else {
			const toast = state.undoToast;
			elements.undoToastEl.classList.remove('is-hidden');
			elements.undoToastEl.replaceChildren();

			const msg = document.createElement('span');
			msg.className = 'hk-history-undo-text';
			msg.textContent = `Deleted "${toast.title}"`;

			const undoBtn = document.createElement('button');
			undoBtn.type = 'button';
			undoBtn.className = 'hk-history-undo-btn';
			undoBtn.textContent = UI_TEXT.HISTORY_UNDO;
			undoBtn.addEventListener('click', () => {
				callbacks.onUndoDelete(toast.conversationId);
			});

			elements.undoToastEl.appendChild(msg);
			elements.undoToastEl.appendChild(undoBtn);
		}
	}
}
