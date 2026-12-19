import { TOP_BAR_ITEM_IDS, UI_TEXT } from '../../../../constants';
import type { BookmarksViewMode } from '../bookmarks/config';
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
import {
	VsCodeWebviewApi,
	createComposerState,
} from './client/state/composerState';
import type {
	ExtensionToWebviewMessage,
	PromptInputConfig,
	WebviewToExtensionMessage,
} from './config';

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
	const messageList = document.getElementById('message-list');
	const emptyState = document.getElementById('empty-state');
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

	attachContextDropZone(dropZoneEl, vscode);

	/** Hides the Chat view only when Bookmarks is opened in full-window mode; keeps it visible in split mode. */
	function setChatViewVisibility(actionId: string, bookmarksMode?: BookmarksViewMode): void {
		const isBookmarksFull = actionId === TOP_BAR_ITEM_IDS.BOOKMARKS && bookmarksMode === 'full';
		chatViewEl?.classList.toggle('is-hidden', isBookmarksFull);
	}

	window.addEventListener('hk-topbar-tab-change', (event: Event) => {
		const customEvent = event as CustomEvent<{
			actionId?: string;
			bookmarksMode?: BookmarksViewMode;
		}>;
		if (customEvent.detail?.actionId) {
			setChatViewVisibility(customEvent.detail.actionId, customEvent.detail.bookmarksMode);
		}
	});

	window.addEventListener('message', (event: MessageEvent<ExtensionToWebviewMessage>) => {
		const data = event.data;
		if (!data || typeof data.type !== 'string') {
			return;
		}
		switch (data.type) {
			case 'syncMessages': {
				messageListController.syncMessages(data.messages);
				break;
			}
			case 'messageAdded': {
				if (data.message) {
					messageListController.appendMessage(data.message);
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
				state.attachedContext = data.items ?? [];
				syncContextViews();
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
				if (data.item) {
					mentionPickerController.handleContextItemAttached(
						data.item,
						data.pendingMentionId
					);
				}
				break;
			}
			case 'syncHarnessState': {
				optionsController.applyHarnessState(data);
				messageListController.syncAuthBanner(data);
				textareaControllerRef?.updateSendButtonState();
				break;
			}
			case 'turnStarted': {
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
				textareaControllerRef?.updateSendButtonState();
				break;
			}
			case 'assistantTextDelta': {
				messageListController.appendAssistantTextDelta(data.messageId, data.delta);
				break;
			}
			case 'assistantThoughtDelta': {
				messageListController.appendAssistantThoughtDelta(data.messageId, data.delta);
				break;
			}
			case 'turnUsageUpdated': {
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
				messageListController.updateTurnPlan(data.messageId, data.steps);
				break;
			}
			case 'toolCallUpdated': {
				messageListController.updateToolCall(data.messageId, data.toolCall);
				break;
			}
			case 'toolApprovalRequested': {
				messageListController.showToolApproval(data.messageId, data.request);
				break;
			}
			case 'agentQuestionRequested': {
				messageListController.showAgentQuestion(data.messageId, data.request);
				break;
			}
			case 'turnCompleted': {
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
				textareaControllerRef?.updateSendButtonState();
				break;
			}
			default:
				break;
		}
	});

	vscode.postMessage({ type: 'ready' });
})();
