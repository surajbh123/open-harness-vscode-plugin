import * as crypto from 'crypto';
import * as vscode from 'vscode';
import { LOG_SCOPES, SIDE_PANEL, TOP_BAR_ITEM_IDS } from '../../constants';
import type { HarnessRegistry, HarnessSessionManager } from '../../harness';
import { BookmarkStore } from '../../stateStore/bookmarkStore';
import { ContextStore, type ContextReference } from '../../stateStore/context';
import type { ConversationStore } from '../../stateStore/conversationStore';
import { LineStore, SelectedLineChunk } from '../../stateStore/lineStore';
import { MessageStore } from '../../stateStore/messageStore';
import type { WorkspaceStorageService } from '../../stateStore/storage';
import { logger } from '../../utils/logger/logger';
import { redactPayload } from '../../utils/security/secretRedactor';
import { handleBookmarksWebviewMessage } from './bookmarksMessageHandler';
import { HarnessMessageHandler } from './harnessMessageHandler';
import {
	WorkspaceIndex,
	handleContextWebviewMessage,
	openFileInEditor,
	openSelectionInEditor,
	toWorkspaceRelativePath,
} from './context';
import {
	BookmarksConfig,
	BookmarksExtensionToWebviewMessage,
	BookmarksViewMode,
	BookmarksWebviewToExtensionMessage,
	DEFAULT_BOOKMARKS_CONFIG,
	getBookmarksMarkup,
	getBookmarksScript,
	getBookmarksStyles,
} from './components/bookmarks';
import { getHarnessOutputStyles } from './components/harnessOutput';
import { getMermaidScript, getMermaidStyles } from './components/mermaid';
import {
	DEFAULT_PROMPT_INPUT_CONFIG,
	ExtensionToWebviewMessage,
	PromptInputConfig,
	WebviewToExtensionMessage,
	getPromptInputMarkup,
	getPromptInputScript,
	getPromptInputStyles,
} from './components/promptInput';
import {
	DEFAULT_TOP_BAR_CONFIG,
	TopBarConfig,
	TopBarExtensionToWebviewMessage,
	TopBarWebviewToExtensionMessage,
	getTopBarMarkup,
	getTopBarScript,
	getTopBarStyles,
} from './components/topBar';

type SidePanelWebviewToExtensionMessage =
	| WebviewToExtensionMessage
	| TopBarWebviewToExtensionMessage
	| BookmarksWebviewToExtensionMessage;

type SidePanelExtensionToWebviewMessage =
	| ExtensionToWebviewMessage
	| TopBarExtensionToWebviewMessage
	| BookmarksExtensionToWebviewMessage;

/** Builds a compact, base64-free summary of an attached context reference for dev logs. */
function summarizeContextRefForDevLog(item: ContextReference): Record<string, unknown> {
	if (item.kind === 'lines') {
		return {
			id: item.id,
			kind: item.kind,
			path: item.relativePath || item.path,
			startLine: item.startLine,
			endLine: item.endLine,
			lineCount: item.lines.length,
			...(item.note ? { note: item.note } : {}),
		};
	}
	if (item.kind === 'image') {
		return {
			id: item.id,
			kind: item.kind,
			displayName: item.displayName,
			mimeType: item.mimeType,
			byteLength: item.byteLength,
			path: item.path,
		};
	}
	if (item.kind === 'folder') {
		return {
			id: item.id,
			kind: item.kind,
			path: item.relativePath || item.path,
			fileCount: item.fileCount,
		};
	}
	return {
		id: item.id,
		kind: item.kind,
		path: item.relativePath || item.path,
		lineCount: item.lineCount,
	};
}

/** Summarizes an inbound webview-to-host message for dev logging with secret redaction and without raw base64 blobs. */
function summarizeWebviewMessageForDevLog(message: SidePanelWebviewToExtensionMessage): unknown {
	if (message.type === 'attachImageData') {
		return {
			type: message.type,
			displayName: message.displayName,
			mimeType: message.mimeType,
			base64Length: message.base64Data.length,
			width: message.width,
			height: message.height,
		};
	}
	return redactPayload(message);
}

/** Summarizes an outbound host-to-webview message for dev logging while preserving live turn payloads. */
function summarizeHostMessageForDevLog(message: SidePanelExtensionToWebviewMessage): unknown {
	switch (message.type) {
		case 'syncMessages':
			return { type: message.type, messageCount: message.messages.length };
		case 'syncBookmarks':
			return {
				type: message.type,
				bookmarkCount: message.bookmarks.length,
				trashedCount: message.trashedBookmarks.length,
				categoryCount: message.categories.length,
				activeCategoryId: message.activeCategoryId,
			};
		case 'syncAttachedContext':
			return {
				type: message.type,
				items: message.items.map(summarizeContextRefForDevLog),
			};
		case 'contextItemAttached':
			return {
				type: message.type,
				item: summarizeContextRefForDevLog(message.item),
				insertInline: message.insertInline,
				pendingMentionId: message.pendingMentionId,
			};
		case 'syncHarnessState':
			return {
				type: message.type,
				activeHarnessId: message.activeHarnessId,
				connectionState: message.connectionState,
				currentModelId: message.currentModelId,
				currentModeId: message.currentModeId,
				currentEffortId: message.currentEffortId,
				modelCount: message.models.length,
				modeCount: message.modes.length,
				effortCount: message.effortLevels.length,
				slashCommandCount: message.slashCommands.length,
				activeTurn: message.activeTurn,
				contextWindow: message.contextWindow,
				errorMessage: message.errorMessage,
				isRefreshingHarnesses: message.isRefreshingHarnesses,
			};
		case 'messageAdded':
			return redactPayload({
				type: message.type,
				id: message.message.id,
				role: message.message.role,
				harnessId: message.message.harnessId,
				status: message.message.status,
				text: message.message.text,
				thoughts: message.message.thoughts,
				attachedContextCount: message.message.attachedContext?.length ?? 0,
				toolCallCount: message.message.toolCalls?.length ?? 0,
				errorMessage: message.message.errorMessage,
			});
		case 'turnCompleted':
			return redactPayload({
				type: message.type,
				messageId: message.messageId,
				turnId: message.turnId,
				status: message.status,
				errorMessage: message.errorMessage,
				finalText: message.finalMessage?.text,
				thoughts: message.finalMessage?.thoughts,
				toolCallCount: message.finalMessage?.toolCalls?.length ?? 0,
				usage: message.finalMessage?.usage,
			});
		default:
			return redactPayload(message);
	}
}

/** Optional agent harness services injected into {@link ZolariSidePanelProvider}. */
export interface SidePanelHarnessServices {
	conversationStore: ConversationStore;
	harnessRegistry: HarnessRegistry;
	harnessSessionManager: HarnessSessionManager;
	workspaceStorageService?: WorkspaceStorageService;
	storageUri?: vscode.Uri;
	/** Defaults to `true`; pass `false` in isolated test providers to skip `zolari-diff` registration. */
	registerDiffProvider?: boolean;
}

export class ZolariSidePanelProvider implements vscode.WebviewViewProvider {
	/** Extension root URI used to scope webview local resource access. */
	private readonly extensionUri: vscode.Uri;

	/** Session-scoped store collecting messages submitted from the side panel. */
	private readonly messageStore: MessageStore;

	/** Session-scoped store holding editor selections attached to the chat composer. */
	private readonly chatSelectionStore: LineStore;

	/** Session-scoped unified store holding attached folders, files, and line ranges. */
	private readonly contextStore: ContextStore;

	/** Cached workspace file and folder index powering `@` and `@F:` mention lookups. */
	private readonly workspaceIndex: WorkspaceIndex;

	/** Session-scoped store holding bookmarked editor selections. */
	private readonly bookmarkStore: BookmarkStore;

	/** Active declarative configuration for the bottom prompt composer options. */
	private promptInputConfig: PromptInputConfig;

	/** Active declarative configuration for the customizable top bar title and items. */
	private topBarConfig: TopBarConfig;

	/** Active declarative configuration for the bookmarks view copy and tooltips. */
	private bookmarksConfig: BookmarksConfig;

	/** Active display mode of the bookmarks pane (`hidden`, half-height `split`, or `full`). */
	private bookmarksViewMode: BookmarksViewMode = 'hidden';

	/** Active webview view instance while the side panel is alive. */
	private webviewView?: vscode.WebviewView;

	/** Optional bridge connecting side-panel prompt submissions and options to agent harnesses. */
	private readonly harnessMessageHandler?: HarnessMessageHandler;

	/** Optional workspace storage service for attachment staging and least-privilege webview roots. */
	private readonly workspaceStorageService?: WorkspaceStorageService;

	/** Optional workspace storage URI for legacy fallback references. */
	private readonly storageUri?: vscode.Uri;

	/** Initializes the side panel provider with stores and optional UI configs. */
	public constructor(
		extensionUri: vscode.Uri,
		messageStore: MessageStore,
		promptInputConfig: PromptInputConfig = DEFAULT_PROMPT_INPUT_CONFIG,
		topBarConfig: TopBarConfig = DEFAULT_TOP_BAR_CONFIG,
		chatSelectionStore: LineStore = new LineStore(),
		bookmarkStore: BookmarkStore = new BookmarkStore(),
		bookmarksConfig: BookmarksConfig = DEFAULT_BOOKMARKS_CONFIG,
		contextStore: ContextStore = new ContextStore(),
		harnessServices?: SidePanelHarnessServices
	) {
		this.extensionUri = extensionUri;
		this.messageStore = messageStore;
		this.chatSelectionStore = chatSelectionStore;
		this.contextStore = contextStore;
		this.workspaceIndex = new WorkspaceIndex();
		this.bookmarkStore = bookmarkStore;
		this.promptInputConfig = promptInputConfig;
		this.topBarConfig = topBarConfig;
		this.bookmarksConfig = bookmarksConfig;
		if (harnessServices) {
			this.workspaceStorageService = harnessServices.workspaceStorageService;
			this.storageUri = harnessServices.storageUri;
			this.harnessMessageHandler = new HarnessMessageHandler({
				conversationStore: harnessServices.conversationStore,
				messageStore: this.messageStore,
				harnessRegistry: harnessServices.harnessRegistry,
				harnessSessionManager: harnessServices.harnessSessionManager,
				workspaceStorageService: harnessServices.workspaceStorageService,
				getWebview: () => this.webviewView?.webview,
				postToWebview: (payload) => this.postToWebview(payload),
				registerDiffProvider: harnessServices.registerDiffProvider,
			});
		}
	}

	/** Synchronously cancels pending checkpoint timers and queues their snapshots for shutdown flush. */
	public flushPersistenceSync(): void {
		this.harnessMessageHandler?.flushPendingCheckpointsSync();
	}

	/** Disposes internal workspace index watchers and harness subscriptions held by this provider. */
	public dispose(): void {
		this.harnessMessageHandler?.dispose();
		this.workspaceIndex.dispose();
	}

	/** Pushes updated harness discovery and persisted conversation state to the webview. */
	public notifyHarnessDiscoveryReady(): void {
		this.harnessMessageHandler?.notifyDiscoveryReady();
	}

	/** Returns the session-scoped message store backing this side panel. */
	public getMessageStore(): MessageStore {
		return this.messageStore;
	}

	/** Returns the session-scoped store holding pending chat selection chips. */
	public getChatSelectionStore(): LineStore {
		return this.chatSelectionStore;
	}

	/** Returns the session-scoped unified context store holding pending folders, files, and lines. */
	public getContextStore(): ContextStore {
		return this.contextStore;
	}

	/** Returns the session-scoped store holding bookmarked line chunks. */
	public getBookmarkStore(): BookmarkStore {
		return this.bookmarkStore;
	}

	/** Adds editor or bookmark line chunks into the unified context store and syncs the webview. */
	public addLineChunksToContext(
		chunks: readonly SelectedLineChunk[],
		focusChatTab = true
	): void {
		if (chunks.length > 0) {
			this.contextStore.addLineChunks(chunks, toWorkspaceRelativePath);
		}
		if (focusChatTab) {
			this.setTopBarActiveItem(TOP_BAR_ITEM_IDS.CHAT, 'hidden');
		}
		this.postAttachedContextSync();
		this.postChatSelectionsSync();
	}

	/** Switches to the Chat tab and syncs attached selection chips and unified context to the webview. */
	public syncChatSelections(focusChatTab = true): void {
		const existingChunks = this.chatSelectionStore.getChunks();
		if (existingChunks.length > 0) {
			this.contextStore.addLineChunks(existingChunks, toWorkspaceRelativePath);
		}
		if (focusChatTab) {
			this.setTopBarActiveItem(TOP_BAR_ITEM_IDS.CHAT, 'hidden');
		}
		this.postAttachedContextSync();
		this.postChatSelectionsSync();
	}

	/** Opens Bookmarks (split by default, preserving full mode) and syncs stored bookmarks to the webview. */
	public syncBookmarks(focusBookmarksTab = true): void {
		if (focusBookmarksTab) {
			const nextMode: BookmarksViewMode = this.bookmarksViewMode === 'full' ? 'full' : 'split';
			this.setTopBarActiveItem(TOP_BAR_ITEM_IDS.BOOKMARKS, nextMode);
		}
		this.postBookmarksSync();
	}

	/** Returns the active declarative configuration for the side panel top bar. */
	public getTopBarConfig(): TopBarConfig {
		return this.topBarConfig;
	}

	/** Returns whether the Zolari side panel webview is currently visible. */
	public isVisible(): boolean {
		return Boolean(this.webviewView?.visible);
	}

	/** Updates the customizable prompt input configuration and syncs it to the active webview. */
	public updatePromptInputConfig(config: PromptInputConfig): void {
		this.promptInputConfig = config;
		this.postToWebview({ type: 'updateConfig', config });
	}

	/** Updates the customizable top bar configuration and syncs it to the active webview. */
	public updateTopBarConfig(config: TopBarConfig): void {
		this.topBarConfig = config;
		this.postToWebview({ type: 'updateTopBarConfig', config });
	}

	/** Updates the bookmarks view configuration and syncs it to the active webview. */
	public updateBookmarksConfig(config: BookmarksConfig): void {
		this.bookmarksConfig = config;
		this.postToWebview({ type: 'updateBookmarksConfig', config });
	}

	/** Programmatically selects an active top bar tab (and optional bookmarks mode) and syncs it to the webview. */
	public setTopBarActiveItem(actionId: string, bookmarksMode?: BookmarksViewMode): void {
		this.bookmarksViewMode =
			actionId === TOP_BAR_ITEM_IDS.BOOKMARKS ? (bookmarksMode ?? 'split') : 'hidden';
		this.topBarConfig = {
			...this.topBarConfig,
			items: this.topBarConfig.items.map((item) =>
				item.variant === 'tab' ? { ...item, active: item.id === actionId } : item
			),
		};
		this.postToWebview({
			type: 'setTopBarActiveItem',
			actionId,
			bookmarksMode: this.bookmarksViewMode,
		});
	}

	/**
	 * Configures and renders the Zolari webview inside VS Code's Secondary Side Bar
	 * when the view becomes visible for the first time. Sets webview script permissions,
	 * applies a nonce-based CSP HTML shell embedding the prompt input component, wires
	 * webview message listeners to {@link MessageStore}, and registers disposal cleanup.
	 *
	 * @example
	 * vscode.window.registerWebviewViewProvider('Zolari.sidePanelView', provider);
	 *
	 * @see https://code.visualstudio.com/api/references/vscode-api#WebviewViewProvider
	 */
	public resolveWebviewView(
		webviewView: vscode.WebviewView,
		_context: vscode.WebviewViewResolveContext,
		_token: vscode.CancellationToken
	): void {
		this.webviewView = webviewView;

		const localResourceRoots: vscode.Uri[] = [this.extensionUri];
		const attachmentsRoot = this.workspaceStorageService?.getAttachmentsRootUri();
		if (attachmentsRoot) {
			localResourceRoots.push(attachmentsRoot);
		}
		webviewView.webview.options = {
			enableScripts: true,
			localResourceRoots,
		};

		webviewView.webview.html = this.getHtmlForWebview(webviewView.webview);

		const messageSubscription = webviewView.webview.onDidReceiveMessage(
			(message: SidePanelWebviewToExtensionMessage) => {
				this.handleWebviewMessage(message);
			}
		);

		webviewView.onDidDispose(() => {
			messageSubscription.dispose();
			this.webviewView = undefined;
			logger.debug(LOG_SCOPES.SIDE_PANEL, 'Zolari side panel view disposed');
		});

		logger.info(LOG_SCOPES.SIDE_PANEL, 'Zolari side panel view resolved');
	}

	/**
	 * Routes incoming messages from the side panel webview to the extension host.
	 * Handles initial synchronization (`ready`), persists non-empty submissions with
	 * attached chat selections (`sendMessage`), manages chat selection chips and
	 * bookmarks (`removeChatSelection`, `removeBookmark`, `clearBookmarks`,
	 * `addBookmarkToChat`, `openSelection`), logs toolbar option interactions
	 * (`optionAction`), and syncs top bar actions (`topBarAction`).
	 */
	private handleWebviewMessage(message: SidePanelWebviewToExtensionMessage): void {
		if (!message || typeof message.type !== 'string') {
			return;
		}
		logger.debug(LOG_SCOPES.SIDE_PANEL, `Webview -> Host (${message.type})`, () =>
			summarizeWebviewMessageForDevLog(message)
		);

		switch (message.type) {
			case 'ready': {
				if (this.harnessMessageHandler) {
					void this.harnessMessageHandler.syncToWebview().then(() => {
						this.postAttachedContextSync();
						this.postChatSelectionsSync();
					});
				} else {
					this.postMessagesSync();
					this.postAttachedContextSync();
					this.postChatSelectionsSync();
				}
				this.postBookmarksSync();
				const activeTab = this.topBarConfig.items.find(
					(item) => item.variant === 'tab' && item.active
				);
				if (activeTab) {
					this.postToWebview({
						type: 'setTopBarActiveItem',
						actionId: activeTab.id,
						bookmarksMode: this.bookmarksViewMode,
					});
				}
				break;
			}
			case 'sendMessage': {
				const trimmedText = typeof message.text === 'string' ? message.text.trim() : '';
				if (!trimmedText) {
					return;
				}
				const attachedContext = this.contextStore.getItems();
				const attachedSelections =
					attachedContext.length > 0
						? this.contextStore.toLineChunks()
						: this.chatSelectionStore.getChunks();
				const storedMessage = this.messageStore.addMessage(
					message.text,
					message.selectedOptions,
					attachedSelections,
					{
						attachedContext,
						inlineMentions: message.inlineMentions,
					}
				);
				if (attachedContext.length > 0 || this.chatSelectionStore.getChunks().length > 0) {
					this.contextStore.clearItems();
					this.chatSelectionStore.clearChunks();
					this.postAttachedContextSync();
					this.postChatSelectionsSync();
				}
				logger.info(LOG_SCOPES.SIDE_PANEL, 'Stored side panel message', () => ({
					id: storedMessage.id,
					text: storedMessage.text,
					totalMessages: this.messageStore.getMessages().length,
					selectedOptions: storedMessage.selectedOptions,
					attachedContextCount: attachedContext.length,
					attachedContext: attachedContext.map(summarizeContextRefForDevLog),
					inlineMentionsCount: storedMessage.inlineMentions?.length ?? 0,
				}));
				this.postToWebview({ type: 'messageAdded', message: storedMessage });
				if (this.harnessMessageHandler) {
					void this.harnessMessageHandler.handlePromptSubmission(storedMessage);
				}
				break;
			}
			case 'removeChatSelection': {
				const removedLegacy = this.chatSelectionStore.removeChunk(message.chunkId);
				const removedContext = this.contextStore.removeItem(message.chunkId);
				if (removedLegacy || removedContext) {
					this.postAttachedContextSync();
					this.postChatSelectionsSync();
				}
				break;
			}
			case 'openSelection': {
				void openSelectionInEditor(message.fileName, message.startLine, message.endLine);
				break;
			}
			case 'optionAction': {
				logger.debug(LOG_SCOPES.SIDE_PANEL, 'Side panel option action', () => ({
					optionId: message.optionId,
					value: message.value,
				}));
				break;
			}
			case 'topBarAction': {
				this.syncTopBarItemState(message.actionId, message.active, message.bookmarksMode);
				logger.debug(LOG_SCOPES.SIDE_PANEL, 'Side panel top bar action', () => ({
					actionId: message.actionId,
					active: message.active,
					bookmarksMode: this.bookmarksViewMode,
				}));
				break;
			}
			default: {
				const handledHarness = this.harnessMessageHandler?.handleWebviewMessage(
					message as WebviewToExtensionMessage
				);
				if (handledHarness) {
					break;
				}
				const handledContext = handleContextWebviewMessage(
					message as WebviewToExtensionMessage,
					{
						contextStore: this.contextStore,
						workspaceIndex: this.workspaceIndex,
						workspaceStorageService: this.workspaceStorageService,
						storageUri: this.storageUri,
						syncAttachedContext: () => {
							this.postAttachedContextSync();
							this.postChatSelectionsSync();
						},
						postToWebview: (payload) => this.postToWebview(payload),
					}
				);
				if (handledContext) {
					break;
				}
				handleBookmarksWebviewMessage(message as BookmarksWebviewToExtensionMessage, {
					bookmarkStore: this.bookmarkStore,
					chatSelectionStore: this.chatSelectionStore,
					addLineChunksToContext: (chunks, focusChatTab) =>
						this.addLineChunksToContext(chunks, focusChatTab),
					syncBookmarks: () => this.postBookmarksSync(),
					syncChatSelections: (focusChatTab) => this.syncChatSelections(focusChatTab),
					shouldFocusChatOnAdd: () => this.bookmarksViewMode === 'full',
					openFileInEditor: (fileName) => openFileInEditor(fileName),
				});
				break;
			}
		}
	}

	/** Synchronizes active tab, toggle state, and bookmarks display mode into host state after a user click. */
	private syncTopBarItemState(
		actionId: string,
		active?: boolean,
		bookmarksMode?: BookmarksViewMode
	): void {
		const clickedItem = this.topBarConfig.items.find((item) => item.id === actionId);
		if (!clickedItem) {
			return;
		}

		if (clickedItem.variant === 'tab') {
			this.bookmarksViewMode =
				actionId === TOP_BAR_ITEM_IDS.BOOKMARKS ? (bookmarksMode ?? 'split') : 'hidden';
			this.topBarConfig = {
				...this.topBarConfig,
				items: this.topBarConfig.items.map((item) =>
					item.variant === 'tab' ? { ...item, active: item.id === actionId } : item
				),
			};
		} else if (clickedItem.variant === 'toggle' && typeof active === 'boolean') {
			this.topBarConfig = {
				...this.topBarConfig,
				items: this.topBarConfig.items.map((item) =>
					item.id === actionId ? { ...item, active } : item
				),
			};
		}
	}

	/** Sends all messages currently stored in {@link MessageStore} to the active webview. */
	private postMessagesSync(): void {
		this.postToWebview({
			type: 'syncMessages',
			messages: this.messageStore.getMessages(),
		});
	}

	/** Sends all pending unified context references (folders, files, lines) to the active webview. */
	private postAttachedContextSync(): void {
		this.postToWebview({
			type: 'syncAttachedContext',
			items: this.contextStore.getItems(),
		});
	}

	/** Sends all pending chat selection chunks to the active webview. */
	private postChatSelectionsSync(): void {
		this.postToWebview({
			type: 'syncChatSelections',
			selections: this.chatSelectionStore.getChunks(),
		});
	}

	/** Sends the full bookmark store snapshot (active, trash, categories, active category) to the webview. */
	private postBookmarksSync(): void {
		const snapshot = this.bookmarkStore.getSnapshot();
		this.postToWebview({
			type: 'syncBookmarks',
			bookmarks: snapshot.bookmarks,
			trashedBookmarks: snapshot.trashedBookmarks,
			categories: snapshot.categories,
			activeCategoryId: snapshot.activeCategoryId,
		});
	}

	/** Posts a typed extension-to-webview message when the webview view is active. */
	private postToWebview(message: SidePanelExtensionToWebviewMessage): void {
		if (!this.webviewView) {
			return;
		}
		logger.debug(LOG_SCOPES.SIDE_PANEL, `Host -> Webview (${message.type})`, () =>
			summarizeHostMessageForDevLog(message)
		);
		void this.webviewView.webview.postMessage(message);
	}

	/** Builds the themed HTML shell with a strict Content Security Policy, top bar, bookmarks view, and prompt composer. */
	private getHtmlForWebview(webview: vscode.Webview): string {
		const nonce = this.createNonce();

		return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1.0" />
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';" />
	<title>${SIDE_PANEL.TITLE}</title>
	<style>
		:root {
			color-scheme: light dark;
		}
		html, body {
			height: 100%;
			margin: 0;
			padding: 0;
		}
		body {
			display: flex;
			flex-direction: column;
			overflow: hidden;
			font-family: var(--vscode-font-family);
			font-size: var(--vscode-font-size);
			color: var(--vscode-foreground);
			background-color: var(--vscode-sideBar-background);
		}
	</style>
	${getTopBarStyles(webview, this.extensionUri)}
	${getPromptInputStyles(webview, this.extensionUri)}
	${getHarnessOutputStyles(webview, this.extensionUri)}
	${getMermaidStyles(webview, this.extensionUri)}
	${getBookmarksStyles(webview, this.extensionUri)}
</head>
<body>
	${getTopBarMarkup(this.topBarConfig)}
	${getBookmarksMarkup(this.bookmarksConfig)}
	${getPromptInputMarkup(this.promptInputConfig)}
	${getTopBarScript(webview, this.extensionUri, nonce, this.topBarConfig)}
	${getBookmarksScript(webview, this.extensionUri, nonce, this.bookmarksConfig)}
	${getMermaidScript(webview, this.extensionUri, nonce)}
	${getPromptInputScript(webview, this.extensionUri, nonce, this.promptInputConfig)}
</body>
</html>`;
	}

	/** Generates a cryptographically random hex nonce for the webview Content Security Policy. */
	private createNonce(): string {
		return crypto.randomBytes(16).toString('hex');
	}
}
