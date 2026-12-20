import { TOP_BAR_ITEM_IDS, UI_TEXT } from '../../../../constants';
import type { BookmarksViewMode } from '../bookmarks/config';
import { getVsCodeApi } from '../shared/client/vscodeApi';
import {
	readWebviewState,
	saveConversationDraft,
} from '../shared/client/webviewState';
import type { TopBarConversationMeta } from '../topBar/config';
import {
	createOptionsController,
	createTextareaController,
} from './client/composer';
import {
	attachContextDropZone,
	renderAttachedContext,
} from './client/contextTray';
import { createMentionPickerController } from './client/mentionPicker';
import { createMessageListController } from './client/messages';
import { createSlashPickerController } from './client/slashPicker';
import { createComposerState } from './client/state/composerState';
import type {
	ExtensionToWebviewMessage,
	PromptInputConfig,
	WebviewToExtensionMessage,
} from './config';

interface PromptInputBootstrapData {
	config?: PromptInputConfig;
	icons?: Record<string, string>;
}

declare global {
	interface Window {
		__hkPromptInputBootstrap?: PromptInputBootstrapData;
	}
}

(function () {
	const vscode = getVsCodeApi<WebviewToExtensionMessage>();
	const bootstrap = window.__hkPromptInputBootstrap ?? {};

	const chatViewEl = document.getElementById('chat-view');
	const threadTitleBtn = document.getElementById('chat-thread-title-btn') as HTMLButtonElement | null;
	const threadTitleTextEl = document.getElementById('chat-thread-title-text');
	const threadStreamingDotEl = document.getElementById('chat-thread-streaming-dot');
	const threadRenameBtn = document.getElementById('chat-thread-rename-btn') as HTMLButtonElement | null;
	const messageList = document.getElementById('message-list');
	const emptyState = document.getElementById('empty-state');
	const localCommandFeedbackEl = document.getElementById('local-command-feedback');
	const priorityBannerEl = document.getElementById('composer-priority-banner');
	const mentionPickerEl = document.getElementById('mention-picker');
	const slashPickerEl = document.getElementById('slash-picker');
	const optionDropdownEl = document.getElementById('option-dropdown');
	const contextChipsEl = document.getElementById('chat-context-chips');
	const dropZoneEl = document.getElementById('composer-drop-zone');
	const promptForm = document.getElementById('prompt-form') as HTMLFormElement | null;
	const promptInput = document.getElementById('prompt-input') as HTMLTextAreaElement | null;
	const sendButton = document.getElementById('send-button') as HTMLButtonElement | null;
	const hintBar = document.getElementById('hint-bar');
	const hintStatusDotEl = document.getElementById('hint-status-dot');
	const hintTextEl = document.getElementById('hint-text');
	const hintShortcutEl = document.getElementById('hint-shortcut');
	const contextMeterEl = document.getElementById('context-meter');
	const contextMeterFillEl = document.getElementById('context-meter-fill');
	const contextMeterLabelEl = document.getElementById('context-meter-label');
	const compactTriggerBtn = document.getElementById(
		'compact-trigger-btn'
	) as HTMLButtonElement | null;
	const topOptionsEl = document.getElementById('top-options');
	const footerLeftEl = document.getElementById('footer-left-options');
	const footerRightEl = document.getElementById('footer-right-actions');

	if (!messageList || !promptForm || !promptInput || !sendButton) {
		return;
	}

	const initialConfig: PromptInputConfig = bootstrap.config ?? {
		placeholder: UI_TEXT.DEFAULT_PLACEHOLDER,
		topOptions: [],
		footerLeftOptions: [],
		footerRightActions: [],
	};
	const state = createComposerState(initialConfig, bootstrap.icons ?? {});

	// Seed in-memory draft map from namespaced VS Code webview state.
	const persistedSlice = readWebviewState(vscode).promptInput;
	if (persistedSlice?.draftsByConversationId) {
		for (const [convId, persistedDraft] of Object.entries(
			persistedSlice.draftsByConversationId
		)) {
			state.draftsByConversationId.set(convId, {
				text: persistedDraft.text,
				trackedMentions: [],
				scrollTop: 0,
				isPinnedToBottom: true,
			});
		}
	}

	let feedbackTimer: ReturnType<typeof setTimeout> | undefined;

	/**
	 * Renders the single priority-slotted 1-line banner directly above `.hk-composer-outer`.
	 * Priority: `memory-only` > `restricted-mode` > `queuedSwitch` > `quotaWarning` > `ephemeral-window`.
	 */
	function renderPriorityBanner(): void {
		if (!priorityBannerEl) {
			return;
		}
		priorityBannerEl.replaceChildren();

		const storage = state.workspaceStorage;
		const queued = state.harness.queuedSwitch;

		const renderBanner = (
			variant: 'error' | 'warning' | 'info',
			text: string,
			title: string,
			actions: HTMLElement[] = []
		): void => {
			priorityBannerEl.className = `hk-composer-banner hk-composer-banner--${variant}`;
			const textEl = document.createElement('span');
			textEl.className = 'hk-composer-banner-text';
			textEl.textContent = text;
			textEl.title = title;
			priorityBannerEl.appendChild(textEl);

			if (actions.length > 0) {
				const actionsEl = document.createElement('span');
				actionsEl.className = 'hk-composer-banner-actions';
				for (const btn of actions) {
					actionsEl.appendChild(btn);
				}
				priorityBannerEl.appendChild(actionsEl);
			}
		};

		// Priority 1: memory-only storage degradation
		if (storage?.storageMode === 'memory-only') {
			const msg = "Storage unavailable — chats won't persist across restarts.";
			renderBanner('error', msg, msg);
			return;
		}

		// Priority 2: VS Code Restricted Mode
		if (storage && !storage.isTrusted) {
			const trustBtn = document.createElement('button');
			trustBtn.type = 'button';
			trustBtn.className = 'hk-composer-banner-btn';
			trustBtn.textContent = 'Trust Workspace';
			trustBtn.addEventListener('click', () => {
				vscode.postMessage({ type: 'requestWorkspaceTrust' });
			});
			renderBanner(
				'warning',
				'Restricted Mode — external CLI harnesses disabled.',
				'Workspace is untrusted. Trust this workspace to run external CLI agent harnesses.',
				[trustBtn]
			);
			return;
		}

		// Priority 3: Queued mid-turn harness/model switch
		if (queued && (queued.harnessId || queued.modelId)) {
			const targetText =
				queued.harnessDisplayName ??
				queued.harnessId ??
				queued.modelLabel ??
				queued.modelId ??
				'Next';
			const nowBtn = document.createElement('button');
			nowBtn.type = 'button';
			nowBtn.className = 'hk-composer-banner-btn';
			nowBtn.textContent = 'Switch Now';
			nowBtn.title = 'Stop current response and switch immediately';
			nowBtn.addEventListener('click', () => {
				if (queued.harnessId) {
					vscode.postMessage({
						type: 'selectHarness',
						conversationId: state.activeConversationId ?? undefined,
						harnessId: queued.harnessId,
						forceCancelActiveTurn: true,
					});
				} else if (queued.modelId) {
					vscode.postMessage({
						type: 'setHarnessOption',
						conversationId: state.activeConversationId ?? undefined,
						key: 'model',
						value: queued.modelId,
						forceCancelActiveTurn: true,
					});
				}
			});
			const cancelBtn = document.createElement('button');
			cancelBtn.type = 'button';
			cancelBtn.className = 'hk-composer-banner-dismiss';
			cancelBtn.textContent = '×';
			cancelBtn.title = 'Cancel queued switch';
			cancelBtn.setAttribute('aria-label', 'Cancel queued switch');
			cancelBtn.addEventListener('click', () => {
				vscode.postMessage({
					type: 'cancelQueuedSwitch',
					conversationId: state.activeConversationId ?? undefined,
				});
			});
			renderBanner(
				'info',
				`Next: ${targetText}`,
				`Queued switch to ${targetText} after this turn finishes`,
				[nowBtn, cancelBtn]
			);
			return;
		}

		// Priority 4: Workspace storage quota warning
		if (storage?.quotaWarning) {
			const usedMb = (storage.quotaWarning.usedBytes / (1024 * 1024)).toFixed(1);
			const limitMb = (storage.quotaWarning.limitBytes / (1024 * 1024)).toFixed(0);
			const msg = `Workspace storage nearing limit (${usedMb} / ${limitMb} MB).`;
			renderBanner('warning', msg, msg);
			return;
		}

		// Priority 5: Ephemeral no-folder window notice
		if (storage?.storageMode === 'ephemeral-window' && !state.ephemeralBannerDismissed) {
			const dismissBtn = document.createElement('button');
			dismissBtn.type = 'button';
			dismissBtn.className = 'hk-composer-banner-dismiss';
			dismissBtn.textContent = '×';
			dismissBtn.title = 'Dismiss notice';
			dismissBtn.setAttribute('aria-label', 'Dismiss notice');
			dismissBtn.addEventListener('click', () => {
				state.ephemeralBannerDismissed = true;
				renderPriorityBanner();
			});
			renderBanner(
				'info',
				'No folder open — chats scoped to this window.',
				'No workspace folder is open. Conversations are stored in an isolated ephemeral window bucket.',
				[dismissBtn]
			);
			return;
		}

		priorityBannerEl.className = 'hk-composer-banner is-hidden';
	}

	/** Displays a transient floating status toast above the composer without stealing focus or flow space. */
	function showLocalCommandFeedback(
		level: 'info' | 'warning' | 'error',
		text: string
	): void {
		if (!localCommandFeedbackEl) {
			return;
		}
		if (feedbackTimer !== undefined) {
			clearTimeout(feedbackTimer);
		}
		localCommandFeedbackEl.textContent = text;
		localCommandFeedbackEl.className = `hk-local-command-feedback hk-local-command-feedback--${level}`;
		feedbackTimer = setTimeout(() => {
			feedbackTimer = undefined;
			localCommandFeedbackEl.classList.add('is-hidden');
		}, 2500);
	}

	const syncContextViews = (): void => {
		renderAttachedContext(contextChipsEl, state, vscode);
	};

	const optionsController = createOptionsController(
		state,
		{
			promptForm,
			promptInput,
			hintBar,
			hintStatusDotEl,
			hintTextEl,
			hintShortcutEl,
			contextMeterEl,
			contextMeterFillEl,
			contextMeterLabelEl,
			compactTriggerBtn,
			topOptionsEl,
			footerLeftEl,
			footerRightEl,
			optionDropdownEl,
		},
		vscode,
		syncContextViews
	);

	const messageListController = createMessageListController(
		state,
		messageList,
		emptyState,
		vscode
	);

	let textareaControllerRef: ReturnType<typeof createTextareaController> | undefined;
	const mentionPickerController = createMentionPickerController(
		state,
		mentionPickerEl,
		promptInput,
		vscode,
		() => {
			textareaControllerRef?.autoResize();
			textareaControllerRef?.updateSendButtonState();
		}
	);

	const slashPickerController = createSlashPickerController(
		state,
		slashPickerEl,
		promptInput,
		() => {
			textareaControllerRef?.autoResize();
			textareaControllerRef?.updateSendButtonState();
		}
	);

	textareaControllerRef = createTextareaController(
		state,
		promptForm,
		promptInput,
		sendButton,
		vscode,
		{
			handleInput: () => mentionPickerController.handleInput(),
			handleKeyDown: (event) => mentionPickerController.handleKeyDown(event),
			closePicker: () => mentionPickerController.closePicker(),
		},
		{
			handleKeyDown: (event) => optionsController.handleKeyDown(event),
			closeDropdown: () => optionsController.closeDropdown(),
		},
		{
			handleInput: () => slashPickerController.handleInput(),
			handleKeyDown: (event) => slashPickerController.handleKeyDown(event),
			closePicker: () => slashPickerController.closePicker(),
		}
	);

	attachContextDropZone(
		chatViewEl ?? dropZoneEl,
		vscode,
		() => state.activeConversationId ?? undefined,
		dropZoneEl
	);

	/** Updates the slim 28 px Active Conversation Sub-Header title and streaming dot. */
	function updateThreadHeader(title: string, isStreaming: boolean): void {
		if (threadTitleTextEl) {
			threadTitleTextEl.textContent = title || 'New chat';
		}
		if (threadTitleBtn) {
			threadTitleBtn.title = `${title || 'New chat'} — Click to switch conversations`;
		}
		threadStreamingDotEl?.classList.toggle('is-hidden', !isStreaming);
	}

	threadTitleBtn?.addEventListener('click', () => {
		window.dispatchEvent(new CustomEvent('hk-open-history-request'));
	});

	threadRenameBtn?.addEventListener('click', () => {
		vscode.postMessage({
			type: 'requestRenameConversation',
			conversationId: state.activeConversationId ?? undefined,
		});
	});

	window.addEventListener('hk-conversation-meta-update', (event: Event) => {
		const meta = (event as CustomEvent<TopBarConversationMeta>).detail;
		if (!meta) {
			return;
		}
		if (!state.activeConversationId || meta.activeConversationId === state.activeConversationId) {
			updateThreadHeader(meta.activeTitle, meta.isActiveStreaming);
		}
	});

	/** Closes all floating composer pickers and dropdowns cleanly. */
	function closeAllFloatingOverlays(): void {
		mentionPickerController.closePicker();
		slashPickerController.closePicker();
		optionsController.closeDropdown();
	}

	/** Hides `#chat-view` when History or Bookmarks Full Mode is active; keeps it visible in Chat and Bookmarks Split. */
	function setChatViewVisibility(actionId: string, bookmarksMode?: BookmarksViewMode): void {
		const isHidden =
			actionId === TOP_BAR_ITEM_IDS.HISTORY ||
			(actionId === TOP_BAR_ITEM_IDS.BOOKMARKS && bookmarksMode === 'full');
		chatViewEl?.classList.toggle('is-hidden', isHidden);
	}

	window.addEventListener('hk-topbar-tab-change', (event: Event) => {
		closeAllFloatingOverlays();
		const customEvent = event as CustomEvent<{
			actionId?: string;
			bookmarksMode?: BookmarksViewMode;
		}>;
		if (customEvent.detail?.actionId) {
			setChatViewVisibility(customEvent.detail.actionId, customEvent.detail.bookmarksMode);
		}
	});

	/** Validates that an inbound host event belongs to the active conversation and switch generation. */
	function isForActiveConversation(
		conversationId?: string,
		switchGeneration?: number
	): boolean {
		if (conversationId && state.activeConversationId && conversationId !== state.activeConversationId) {
			return false;
		}
		if (switchGeneration !== undefined && switchGeneration < state.switchGeneration) {
			return false;
		}
		return true;
	}

	/** Drops duplicate streaming deltas already reflected in the latest `syncMessages` snapshot. */
	function isFreshDeltaSeq(messageId: string, deltaSeq?: number): boolean {
		if (deltaSeq === undefined) {
			return true;
		}
		const syncedSeq = state.syncedDeltaSeqByMessageId.get(messageId) ?? 0;
		if (deltaSeq <= syncedSeq) {
			return false;
		}
		state.syncedDeltaSeqByMessageId.set(messageId, deltaSeq);
		return true;
	}

	/** Focuses `#prompt-input` with an optional subtle focus highlight pulse. */
	function focusComposerInput(pulse = false): void {
		promptInput?.focus();
		if (pulse && dropZoneEl) {
			dropZoneEl.classList.add('is-focus-pulse');
			setTimeout(() => {
				dropZoneEl.classList.remove('is-focus-pulse');
			}, 450);
		}
	}

	let pendingRestoreScroll: { scrollTop: number; isPinnedToBottom: boolean } | undefined;

	window.addEventListener('message', (event: MessageEvent<ExtensionToWebviewMessage>) => {
		const data = event.data;
		if (!data || typeof data.type !== 'string') {
			return;
		}
		switch (data.type) {
			case 'activeConversationChanged': {
				if (data.switchGeneration < state.switchGeneration) {
					return;
				}
				// Save outgoing conversation draft & scroll position.
				const prevId = state.activeConversationId;
				if (prevId && promptInput) {
					state.draftsByConversationId.set(prevId, {
						text: promptInput.value,
						trackedMentions: [...state.trackedMentions],
						scrollTop: messageList.scrollTop,
						isPinnedToBottom: messageListController.isPinnedToBottom(),
					});
					saveConversationDraft(vscode, prevId, promptInput.value);
				}

				closeAllFloatingOverlays();
				state.activeConversationId = data.conversationId;
				state.switchGeneration = data.switchGeneration;
				state.syncedDeltaSeqByMessageId.clear();
				state.optionValues = {};
				state.attachedContext = [];
				if (state.harness.queuedSwitch) {
					state.harness = { ...state.harness, queuedSwitch: undefined };
				}
				syncContextViews();
				messageListController.clearForConversationSwitch();
				updateThreadHeader(data.title, data.isStreaming === true);
				renderPriorityBanner();

				// Restore incoming conversation draft & scroll target.
				const incomingDraft = state.draftsByConversationId.get(data.conversationId);
				promptInput.value = incomingDraft?.text ?? '';
				state.lastTextareaValue = promptInput.value;
				state.trackedMentions = incomingDraft ? [...incomingDraft.trackedMentions] : [];
				pendingRestoreScroll = incomingDraft
					? {
							scrollTop: incomingDraft.scrollTop,
							isPinnedToBottom: incomingDraft.isPinnedToBottom,
						}
					: { scrollTop: 0, isPinnedToBottom: true };
				textareaControllerRef?.autoResize();
				textareaControllerRef?.updateSendButtonState();
				break;
			}
			case 'focusPromptInput': {
				focusComposerInput(data.pulse === true);
				break;
			}
			case 'evictConversationDraft': {
				state.draftsByConversationId.delete(data.conversationId);
				saveConversationDraft(vscode, data.conversationId, '');
				break;
			}
			case 'syncMessages': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				state.syncedDeltaSeqByMessageId.clear();
				if (data.syncedDeltaSeqByMessageId) {
					for (const [msgId, seq] of Object.entries(data.syncedDeltaSeqByMessageId)) {
						state.syncedDeltaSeqByMessageId.set(msgId, seq);
					}
				}
				messageListController.syncMessages(data.messages);
				if (pendingRestoreScroll) {
					messageListController.restoreScrollPosition(
						pendingRestoreScroll.scrollTop,
						pendingRestoreScroll.isPinnedToBottom
					);
					pendingRestoreScroll = undefined;
				}
				break;
			}
			case 'messageAdded': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				if (data.message) {
					messageListController.appendMessage(data.message);
				}
				break;
			}
			case 'messageUpdated': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				if (data.message) {
					messageListController.updateMessage(data.message);
				}
				break;
			}
			case 'messageRemoved': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				if (data.messageId) {
					messageListController.removeMessage(data.messageId);
				}
				break;
			}
			case 'updateConfig': {
				if (data.config) {
					optionsController.applyConfig(data.config);
				}
				break;
			}
			case 'syncAttachedContext': {
				if (!isForActiveConversation(data.conversationId)) {
					return;
				}
				state.attachedContext = data.items ?? [];
				syncContextViews();
				textareaControllerRef?.updateSendButtonState();
				break;
			}
			case 'contextSearchResults': {
				mentionPickerController.handleSearchResults(
					data.requestId,
					data.trigger,
					data.folders ?? [],
					data.files ?? [],
					data.lines ?? []
				);
				break;
			}
			case 'contextItemAttached': {
				if (!isForActiveConversation(data.conversationId)) {
					return;
				}
				if (data.item) {
					mentionPickerController.handleContextItemAttached(
						data.item,
						data.pendingMentionId
					);
				}
				break;
			}
			case 'syncWorkspaceStorageState': {
				state.workspaceStorage = {
					storageMode: data.storageMode,
					isTrusted: data.isTrusted,
					quotaWarning: data.quotaWarning,
				};
				renderPriorityBanner();
				break;
			}
			case 'syncHarnessState': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				const prevHarnessId = state.harness.activeHarnessId;
				optionsController.applyHarnessState(data);
				if (prevHarnessId && data.activeHarnessId && prevHarnessId !== data.activeHarnessId) {
					slashPickerController.closePicker();
				}
				messageListController.syncAuthBanner(data);
				renderPriorityBanner();
				textareaControllerRef?.updateSendButtonState();
				threadStreamingDotEl?.classList.toggle('is-hidden', !data.activeTurn);
				break;
			}
			case 'turnStarted': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				if (!isFreshDeltaSeq(data.messageId, data.deltaSeq)) {
					return;
				}
				state.harness = {
					...state.harness,
					activeTurn: {
						messageId: data.messageId,
						turnId: data.turnId,
						harnessId: data.harnessId,
					},
				};
				messageListController.handleTurnStarted(
					data.messageId,
					data.turnId,
					data.harnessId,
					data.message
				);
				threadStreamingDotEl?.classList.remove('is-hidden');
				textareaControllerRef?.updateSendButtonState();
				break;
			}
			case 'assistantTextDelta': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				if (!isFreshDeltaSeq(data.messageId, data.deltaSeq)) {
					return;
				}
				messageListController.appendAssistantTextDelta(data.messageId, data.delta);
				break;
			}
			case 'assistantThoughtDelta': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				if (!isFreshDeltaSeq(data.messageId, data.deltaSeq)) {
					return;
				}
				messageListController.appendAssistantThoughtDelta(data.messageId, data.delta);
				break;
			}
			case 'turnUsageUpdated': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				if (data.messageId) {
					messageListController.updateTurnUsage(data.messageId, data.usage);
				}
				if (
					data.usage.contextWindowUsed !== undefined &&
					data.usage.contextWindowSize !== undefined
				) {
					optionsController.applyHarnessState({
						...state.harness,
						contextWindow: {
							used: data.usage.contextWindowUsed,
							size: data.usage.contextWindowSize,
						},
					});
				}
				break;
			}
			case 'turnPlanUpdated': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				if (!isFreshDeltaSeq(data.messageId, data.deltaSeq)) {
					return;
				}
				messageListController.updateTurnPlan(data.messageId, data.steps);
				break;
			}
			case 'toolCallUpdated': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				if (!isFreshDeltaSeq(data.messageId, data.deltaSeq)) {
					return;
				}
				messageListController.updateToolCall(data.messageId, data.toolCall);
				break;
			}
			case 'toolApprovalRequested': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				messageListController.showToolApproval(
					data.messageId,
					data.request,
					data.conversationId
				);
				break;
			}
			case 'agentQuestionRequested': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				messageListController.showAgentQuestion(
					data.messageId,
					data.request,
					data.conversationId
				);
				break;
			}
			case 'turnCompleted': {
				if (!isForActiveConversation(data.conversationId, data.switchGeneration)) {
					return;
				}
				if (!isFreshDeltaSeq(data.messageId, data.deltaSeq)) {
					return;
				}
				if (state.harness.activeTurn?.turnId === data.turnId) {
					state.harness = {
						...state.harness,
						activeTurn: undefined,
					};
				}
				messageListController.completeAssistantTurn(
					data.messageId,
					data.status,
					data.finalMessage,
					data.errorMessage
				);
				threadStreamingDotEl?.classList.add('is-hidden');
				textareaControllerRef?.updateSendButtonState();
				break;
			}
			case 'localCommandFeedback': {
				showLocalCommandFeedback(data.level, data.text);
				break;
			}
			default:
				break;
		}
	});

	vscode.postMessage({ type: 'ready' });
})();
