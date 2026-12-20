import * as crypto from 'crypto';
import * as vscode from 'vscode';
import { LOG_SCOPES, SIDE_PANEL, TOP_BAR_ITEM_IDS } from '../../constants';
import type { HarnessId, HarnessRegistry, HarnessSessionManager } from '../../harness';
import { BookmarkStore } from '../../stateStore/bookmarkStore';
import { ContextStore, type ContextReference } from '../../stateStore/context';
import { ConversationRuntimeRegistry } from '../../stateStore/conversationRuntimeRegistry';
import { ConversationSearchIndex } from '../../stateStore/conversationSearchIndex';
import type { ConversationStore } from '../../stateStore/conversationStore';
import { LineStore, SelectedLineChunk } from '../../stateStore/lineStore';
import { MessageStore } from '../../stateStore/messageStore';
import type { WorkspaceStorageService } from '../../stateStore/storage';
import { logger } from '../../utils/logger/logger';
import { redactPayload } from '../../utils/security/secretRedactor';
import { handleBookmarksWebviewMessage } from './bookmarksMessageHandler';
import { ConversationMessageHandler } from './conversationMessageHandler';
import { ConversationSearchService } from './conversationSearchService';
import { HarnessMessageHandler } from './harnessMessageHandler';
import {
	WorkspaceIndex,
	attachPastedTextAsFile,
	attachResourceUrisToContext,
	handleContextWebviewMessage,
	openFileInEditor,
	openSelectionInEditor,
	stageAndAttachImageBuffer,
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
import {
	ConversationHistoryConfig,
	ConversationHistoryExtensionToWebviewMessage,
	ConversationHistoryWebviewToExtensionMessage,
	DEFAULT_CONVERSATION_HISTORY_CONFIG,
	getConversationHistoryMarkup,
	getConversationHistoryScript,
	getConversationHistoryStyles,
} from './components/conversationHistory';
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
	parseLocalSlashCommand,
	stripEscapedDoubleSlash,
} from './components/promptInput/localSlashCommands';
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
	| BookmarksWebviewToExtensionMessage
	| ConversationHistoryWebviewToExtensionMessage;

type SidePanelExtensionToWebviewMessage =
	| ExtensionToWebviewMessage
	| TopBarExtensionToWebviewMessage
	| BookmarksExtensionToWebviewMessage
	| ConversationHistoryExtensionToWebviewMessage;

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
			return {
				type: message.type,
				conversationId: message.conversationId,
				switchGeneration: message.switchGeneration,
				messageCount: message.messages.length,
			};
		case 'conversationListSync':
			return {
				type: message.type,
				conversationCount: message.conversations.length,
				activeConversationId: message.activeConversationId,
				background: message.background,
			};
		case 'conversationStatusUpdate':
			return {
				type: message.type,
				conversationId: message.conversation.id,
				activityStatus: message.conversation.activityStatus,
				background: message.background,
			};
		case 'conversationSearchResults':
			return {
				type: message.type,
				requestId: message.requestId,
				queryLength: message.query.length,
				hitCount: message.hits.length,
				totalMatches: message.totalMatches,
			};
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

	/** Active declarative configuration for the conversation history view copy. */
	private conversationHistoryConfig: ConversationHistoryConfig =
		DEFAULT_CONVERSATION_HISTORY_CONFIG;

	/** Active display mode of the bookmarks pane (`hidden`, half-height `split`, or `full`). */
	private bookmarksViewMode: BookmarksViewMode = 'hidden';

	/** Active webview view instance while the side panel is alive. */
	private webviewView?: vscode.WebviewView;

	/** Per-conversation runtime isolation registry when harness services are enabled. */
	private readonly runtimeRegistry?: ConversationRuntimeRegistry;

	/** Optional bridge connecting side-panel prompt submissions and options to agent harnesses. */
	private readonly harnessMessageHandler?: HarnessMessageHandler;

	/** Optional multi-conversation CRUD, switching, and History sync handler. */
	private readonly conversationMessageHandler?: ConversationMessageHandler;

	/** Lazily built, RAM-bounded extension-host search index across workspace conversations. */
	private readonly conversationSearchIndex?: ConversationSearchIndex;

	/** Ranked conversation search service powering History search and Command Palette QuickPick. */
	private readonly conversationSearchService?: ConversationSearchService;

	/** Optional workspace storage service for attachment staging and least-privilege webview roots. */
	private readonly workspaceStorageService?: WorkspaceStorageService;
	private readonly storageStateDisposable?: vscode.Disposable;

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
			this.storageStateDisposable = this.workspaceStorageService?.onDidChangeState(() => {
				this.postWorkspaceStorageState();
			});
			this.storageUri = harnessServices.storageUri;
			this.runtimeRegistry = new ConversationRuntimeRegistry();
			this.harnessMessageHandler = new HarnessMessageHandler({
				conversationStore: harnessServices.conversationStore,
				messageStore: this.messageStore,
				runtimeRegistry: this.runtimeRegistry,
				harnessRegistry: harnessServices.harnessRegistry,
				harnessSessionManager: harnessServices.harnessSessionManager,
				workspaceStorageService: harnessServices.workspaceStorageService,
				getWebview: () => this.webviewView?.webview,
				postToWebview: (payload) => this.postToWebview(payload),
				onConversationStatusChanged: (conversationId) => {
					this.conversationMessageHandler?.notifyConversationStatusChanged(conversationId);
				},
				onActiveConversationContextSync: (conversationId) => {
					this.postAttachedContextSync(conversationId);
					this.postChatSelectionsSync(conversationId);
				},
				registerDiffProvider: harnessServices.registerDiffProvider,
			});
			this.conversationSearchIndex = new ConversationSearchIndex(
				harnessServices.conversationStore,
				{
					resolveHarnessDisplayName: (harnessId) =>
						harnessServices.harnessRegistry.getConfig(harnessId as HarnessId)
							?.displayName,
				}
			);
			this.conversationSearchService = new ConversationSearchService(
				this.conversationSearchIndex,
				harnessServices.conversationStore
			);
			this.conversationMessageHandler = new ConversationMessageHandler({
				conversationStore: harnessServices.conversationStore,
				runtimeRegistry: this.runtimeRegistry,
				harnessRegistry: harnessServices.harnessRegistry,
				harnessSessionManager: harnessServices.harnessSessionManager,
				harnessMessageHandler: this.harnessMessageHandler,
				searchService: this.conversationSearchService,
				postToWebview: (payload) => this.postToWebview(payload),
				ensureChatVisible: (preserveBookmarksSplit = true) =>
					this.ensureChatVisible(preserveBookmarksSplit),
			});
		}
	}

	/** Synchronously commits pending soft-deletes and cancels checkpoint timers for shutdown flush. */
	public flushPersistenceSync(): void {
		this.conversationMessageHandler?.commitPendingDeletesSync();
		this.harnessMessageHandler?.flushPendingCheckpointsSync();
	}

	/** Disposes internal workspace index watchers, runtimes, and harness subscriptions held by this provider. */
	public dispose(): void {
		this.storageStateDisposable?.dispose();
		this.conversationSearchIndex?.dispose();
		this.conversationMessageHandler?.dispose();
		this.harnessMessageHandler?.dispose();
		this.runtimeRegistry?.disposeAll();
		this.workspaceIndex.dispose();
	}

	/** Pushes updated harness discovery and persisted conversation state to the webview. */
	public notifyHarnessDiscoveryReady(): void {
		this.harnessMessageHandler?.notifyDiscoveryReady();
	}

	/** Creates a new conversation (or reuses an empty draft) from extension commands or UI actions. */
	public async createNewConversation(): Promise<void> {
		if (this.conversationMessageHandler) {
			await this.conversationMessageHandler.handleCreateConversation();
			return;
		}
		this.ensureChatVisible(true);
		this.postToWebview({ type: 'focusPromptInput', pulse: false });
	}

	/** Ensures the Chat view is visible, optionally preserving Bookmarks Split Mode. */
	public ensureChatVisible(preserveBookmarksSplit = true): void {
		if (
			preserveBookmarksSplit &&
			this.bookmarksViewMode === 'split' &&
			this.isTabActive(TOP_BAR_ITEM_IDS.BOOKMARKS)
		) {
			return;
		}
		this.setTopBarActiveItem(TOP_BAR_ITEM_IDS.CHAT, 'hidden');
	}

	/** Returns the active conversation's message store (or fallback session store when harness is disabled). */
	public getMessageStore(): MessageStore {
		const activeId = this.harnessMessageHandler?.getActiveConversationId();
		if (this.runtimeRegistry && activeId) {
			return this.runtimeRegistry.getOrCreate(activeId).messageStore;
		}
		return this.messageStore;
	}

	/** Returns the active conversation's chat selection store (or fallback session store). */
	public getChatSelectionStore(): LineStore {
		const activeId = this.harnessMessageHandler?.getActiveConversationId();
		if (this.runtimeRegistry && activeId) {
			return this.runtimeRegistry.getOrCreate(activeId).lineStore;
		}
		return this.chatSelectionStore;
	}

	/** Returns the active conversation's unified context store (or fallback session store). */
	public getContextStore(): ContextStore {
		const activeId = this.harnessMessageHandler?.getActiveConversationId();
		if (this.runtimeRegistry && activeId) {
			return this.runtimeRegistry.getOrCreate(activeId).contextStore;
		}
		return this.contextStore;
	}

	/** Returns the session-scoped store holding bookmarked line chunks. */
	public getBookmarkStore(): BookmarkStore {
		return this.bookmarkStore;
	}

	/** Adds editor or bookmark line chunks into the active conversation's context store and syncs the webview. */
	public addLineChunksToContext(
		chunks: readonly SelectedLineChunk[],
		focusChatTab = true
	): void {
		const targetContextStore = this.getContextStore();
		if (chunks.length > 0) {
			targetContextStore.addLineChunks(chunks, toWorkspaceRelativePath);
		}
		if (focusChatTab) {
			this.ensureChatVisible(true);
		}
		this.postAttachedContextSync();
		this.postChatSelectionsSync();
	}

	/** Switches to the Chat tab and syncs attached selection chips and unified context to the webview. */
	public syncChatSelections(focusChatTab = true): void {
		const existingChunks = this.getChatSelectionStore().getChunks();
		if (existingChunks.length > 0) {
			this.getContextStore().addLineChunks(existingChunks, toWorkspaceRelativePath);
		}
		if (focusChatTab) {
			this.ensureChatVisible(true);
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

	/** Attaches files, folders, or images (e.g. from VS Code Explorer or Editor Tab context menu) to the active chat context. */
	public async addResourceUrisToContext(
		uris: readonly vscode.Uri[],
		focusChatTab = true
	): Promise<void> {
		if (uris.length === 0) {
			return;
		}
		if (focusChatTab) {
			this.setTopBarActiveItem(TOP_BAR_ITEM_IDS.CHAT, 'hidden');
		}
		const activeConversationId = this.harnessMessageHandler?.getActiveConversationId();
		const targetContextStore = this.getContextStore();
		await attachResourceUrisToContext(
			uris.map((u) => u.toString()),
			{
				conversationId: activeConversationId,
				contextStore: targetContextStore,
				workspaceIndex: this.workspaceIndex,
				workspaceStorageService: this.workspaceStorageService,
				syncAttachedContext: () => {
					this.postAttachedContextSync(activeConversationId);
					this.postChatSelectionsSync(activeConversationId);
				},
				postToWebview: (payload) => this.postToWebview(payload),
			}
		);
	}

	/** Fallback attachment handler when an OS drag-and-drop supplies raw file bytes without a `file://` URI. */
	public async addDroppedFileBytesToContext(
		fileName: string,
		bytes: Uint8Array,
		focusChatTab = true
	): Promise<void> {
		if (bytes.length === 0) {
			return;
		}
		if (focusChatTab) {
			this.setTopBarActiveItem(TOP_BAR_ITEM_IDS.CHAT, 'hidden');
		}
		const activeConversationId = this.harnessMessageHandler?.getActiveConversationId();
		const deps = {
			conversationId: activeConversationId,
			contextStore: this.getContextStore(),
			workspaceIndex: this.workspaceIndex,
			workspaceStorageService: this.workspaceStorageService,
			syncAttachedContext: () => {
				this.postAttachedContextSync(activeConversationId);
				this.postChatSelectionsSync(activeConversationId);
			},
			postToWebview: (payload: ExtensionToWebviewMessage) => this.postToWebview(payload),
		};
		const buffer = Buffer.from(bytes);
		const attachedImage = await stageAndAttachImageBuffer(buffer, fileName, deps, {
			emitAttached: true,
		});
		if (attachedImage) {
			return;
		}
		const sampleLen = Math.min(buffer.length, 4096);
		for (let i = 0; i < sampleLen; i += 1) {
			if (buffer[i] === 0) {
				return;
			}
		}
		await attachPastedTextAsFile(buffer.toString('utf8'), deps, fileName);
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
		void vscode.commands.executeCommand(
			'setContext',
			'zolari.historyViewVisible',
			actionId === TOP_BAR_ITEM_IDS.HISTORY
		);
		this.postToWebview({
			type: 'setTopBarActiveItem',
			actionId,
			bookmarksMode: this.bookmarksViewMode,
		});
	}

	/** Returns `true` when the Conversation History tab is currently visible in the side panel. */
	public isHistoryViewVisible(): boolean {
		return this.isTabActive(TOP_BAR_ITEM_IDS.HISTORY);
	}

	/** Switches to the specified conversation thread and focuses the Chat composer. */
	public async switchConversation(conversationId: string): Promise<void> {
		await this.conversationMessageHandler?.handleSwitchConversation(conversationId);
	}

	/** Opens the interactive rename prompt for the specified or active conversation. */
	public async renameConversationInteractive(conversationId?: string): Promise<void> {
		await this.conversationMessageHandler?.handleRequestRenameConversation(conversationId);
	}

	/** Opens the History tab and focuses the inline search input (optionally pre-filled). */
	public focusHistorySearch(initialQuery?: string): void {
		this.setTopBarActiveItem(TOP_BAR_ITEM_IDS.HISTORY);
		void this.conversationMessageHandler?.syncConversationList();
		this.postToWebview({
			type: 'focusHistorySearch',
			...(initialQuery !== undefined ? { initialQuery } : {}),
		});
	}

	/** Returns the workspace-scoped {@link ConversationSearchService}, when harness services are enabled. */
	public getConversationSearchService(): ConversationSearchService | undefined {
		return this.conversationSearchService;
	}

	/** Returns IDs of conversations currently in their 5-second soft-delete Undo buffer. */
	public getPendingDeleteConversationIds(): ReadonlySet<string> {
		return this.conversationMessageHandler?.getPendingDeleteIds() ?? new Set<string>();
	}

	/** Returns the active conversation ID tracked by the harness/conversation runtime. */
	public getActiveConversationId(): string | undefined {
		return this.harnessMessageHandler?.getActiveConversationId();
	}

	/** Returns the most recently selected harness ID. */
	public getLastSelectedHarnessId(): string | undefined {
		return this.harnessMessageHandler?.getLastSelectedHarnessId();
	}

	/** Returns `true` when the given top bar tab ID is currently marked active. */
	private isTabActive(actionId: string): boolean {
		return this.topBarConfig.items.some(
			(item) => item.variant === 'tab' && item.id === actionId && item.active === true
		);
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
						this.postWorkspaceStorageState();
						void this.conversationMessageHandler?.syncConversationList();
					});
				} else {
					this.postMessagesSync();
					this.postAttachedContextSync();
					this.postChatSelectionsSync();
					this.postWorkspaceStorageState();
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
				void this.handleSendMessage(message);
				break;
			}
			case 'executeLocalSlashCommand': {
				if (
					typeof message.command === 'string' &&
					typeof message.args === 'string'
				) {
					void this.conversationMessageHandler?.handleExecuteLocalSlashCommand(
						message.command,
						message.args,
						message.conversationId
					);
				}
				break;
			}
			case 'removeChatSelection': {
				const targetConversationId =
					message.conversationId ?? this.harnessMessageHandler?.getActiveConversationId();
				const targetRuntime =
					this.runtimeRegistry && targetConversationId
						? this.runtimeRegistry.getOrCreate(targetConversationId)
						: undefined;
				const lineStore = targetRuntime?.lineStore ?? this.getChatSelectionStore();
				const ctxStore = targetRuntime?.contextStore ?? this.getContextStore();
				const removedLegacy = lineStore.removeChunk(message.chunkId);
				const removedContext = ctxStore.removeItem(message.chunkId);
				if (removedLegacy || removedContext) {
					if (
						!targetConversationId ||
						targetConversationId === this.harnessMessageHandler?.getActiveConversationId()
					) {
						this.postAttachedContextSync(targetConversationId);
						this.postChatSelectionsSync(targetConversationId);
					}
				}
				break;
			}
			case 'requestWorkspaceTrust': {
				void vscode.commands.executeCommand('workbench.trust.manage');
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
				if (message.actionId === TOP_BAR_ITEM_IDS.NEW_CHAT) {
					void this.createNewConversation();
					break;
				}
				this.syncTopBarItemState(message.actionId, message.active, message.bookmarksMode);
				if (message.actionId === TOP_BAR_ITEM_IDS.HISTORY) {
					void this.conversationMessageHandler?.syncConversationList();
				}
				logger.debug(LOG_SCOPES.SIDE_PANEL, 'Side panel top bar action', () => ({
					actionId: message.actionId,
					active: message.active,
					bookmarksMode: this.bookmarksViewMode,
				}));
				break;
			}
			default: {
				const handledConversation = this.conversationMessageHandler?.handleWebviewMessage(
					message as ConversationHistoryWebviewToExtensionMessage
				);
				if (handledConversation) {
					break;
				}
				const handledHarness = this.harnessMessageHandler?.handleWebviewMessage(
					message as WebviewToExtensionMessage
				);
				if (handledHarness) {
					break;
				}
				const msgConversationId =
					'conversationId' in message && typeof message.conversationId === 'string'
						? message.conversationId
						: this.harnessMessageHandler?.getActiveConversationId();
				const targetContextStore =
					this.runtimeRegistry && msgConversationId
						? this.runtimeRegistry.getOrCreate(msgConversationId).contextStore
						: this.getContextStore();
				const handledContext = handleContextWebviewMessage(
					message as WebviewToExtensionMessage,
					{
						conversationId: msgConversationId,
						contextStore: targetContextStore,
						workspaceIndex: this.workspaceIndex,
						workspaceStorageService: this.workspaceStorageService,
						storageUri: this.storageUri,
						syncAttachedContext: () => {
							if (
								!msgConversationId ||
								msgConversationId === this.harnessMessageHandler?.getActiveConversationId()
							) {
								this.postAttachedContextSync(msgConversationId);
								this.postChatSelectionsSync(msgConversationId);
							}
						},
						postToWebview: (payload) => this.postToWebview(payload),
					}
				);
				if (handledContext) {
					break;
				}
				handleBookmarksWebviewMessage(message as BookmarksWebviewToExtensionMessage, {
					bookmarkStore: this.bookmarkStore,
					chatSelectionStore: this.getChatSelectionStore(),
					addLineChunksToContext: (chunks, focusChatTab) =>
						this.addLineChunksToContext(chunks, focusChatTab),
					syncBookmarks: () => this.postBookmarksSync(),
					syncChatSelections: (focusChatTab) => this.syncChatSelections(focusChatTab),
					shouldFocusChatOnAdd: () =>
						this.bookmarksViewMode === 'full' ||
						this.isTabActive(TOP_BAR_ITEM_IDS.HISTORY),
					openFileInEditor: (fileName) => openFileInEditor(fileName),
				});
				break;
			}
		}
	}

	/**
	 * Awaits conversation hydration before mutating `MessageStore` (preventing pre-hydration
	 * disk overwrites), clears attached context for the target thread, posts `messageAdded`
	 * when still active, and dispatches the turn to {@link HarnessMessageHandler}.
	 */
	private async handleSendMessage(
		message: Extract<WebviewToExtensionMessage, { type: 'sendMessage' }>
	): Promise<void> {
		// Host-side defensive guard: intercept built-in local slash commands even if sent via `sendMessage`.
		const parsedLocal = parseLocalSlashCommand(message.text);
		if (parsedLocal && this.conversationMessageHandler) {
			await this.conversationMessageHandler.handleExecuteLocalSlashCommand(
				parsedLocal.command.name,
				parsedLocal.args,
				message.conversationId
			);
			return;
		}
		// Strip double-slash escape prefix (`//rename foo` -> `/rename foo`) before forwarding to harness.
		const normalizedText = stripEscapedDoubleSlash(message.text);

		let targetConversationId: string | undefined;
		let targetMessageStore = this.messageStore;
		let targetContextStore = this.contextStore;
		let targetLineStore = this.chatSelectionStore;

		if (this.harnessMessageHandler && this.runtimeRegistry) {
			targetConversationId = await this.harnessMessageHandler.ensureConversationHydrated(
				message.conversationId
			);
			const runtime = this.runtimeRegistry.getOrCreate(targetConversationId);
			targetMessageStore = runtime.messageStore;
			targetContextStore = runtime.contextStore;
			targetLineStore = runtime.lineStore;
		}

		const attachedContext = targetContextStore.getItems();
		const attachedSelections =
			attachedContext.length > 0
				? targetContextStore.toLineChunks()
				: targetLineStore.getChunks();
		const storedMessage = targetMessageStore.addMessage(
			normalizedText,
			message.selectedOptions,
			attachedSelections,
			{
				attachedContext,
				inlineMentions: message.inlineMentions,
			}
		);
		if (attachedContext.length > 0 || targetLineStore.getChunks().length > 0) {
			targetContextStore.clearItems();
			targetLineStore.clearChunks();
			if (
				!targetConversationId ||
				targetConversationId === this.harnessMessageHandler?.getActiveConversationId()
			) {
				this.postAttachedContextSync(targetConversationId);
				this.postChatSelectionsSync(targetConversationId);
			}
		}
		logger.info(LOG_SCOPES.SIDE_PANEL, 'Stored side panel message', () => ({
			conversationId: targetConversationId,
			id: storedMessage.id,
			text: storedMessage.text,
			totalMessages: targetMessageStore.getMessages().length,
			selectedOptions: storedMessage.selectedOptions,
			attachedContextCount: attachedContext.length,
			attachedContext: attachedContext.map(summarizeContextRefForDevLog),
			inlineMentionsCount: storedMessage.inlineMentions?.length ?? 0,
		}));
		if (
			!targetConversationId ||
			targetConversationId === this.harnessMessageHandler?.getActiveConversationId()
		) {
			const messageForWebview =
				storedMessage.attachedContext && storedMessage.attachedContext.length > 0
					? {
							...storedMessage,
							attachedContext: this.hydrateContextForWebview(
								storedMessage.attachedContext
							),
						}
					: storedMessage;
			this.postToWebview({
				type: 'messageAdded',
				conversationId: targetConversationId,
				switchGeneration: this.harnessMessageHandler?.getSwitchGeneration(),
				message: messageForWebview,
			});
		}
		if (this.harnessMessageHandler) {
			void this.harnessMessageHandler.handlePromptSubmission(
				storedMessage,
				targetConversationId
			);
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
			void vscode.commands.executeCommand(
				'setContext',
				'zolari.historyViewVisible',
				actionId === TOP_BAR_ITEM_IDS.HISTORY
			);
		} else if (clickedItem.variant === 'toggle' && typeof active === 'boolean') {
			this.topBarConfig = {
				...this.topBarConfig,
				items: this.topBarConfig.items.map((item) =>
					item.id === actionId ? { ...item, active } : item
				),
			};
		}
	}

	/** Sends workspace storage mode, trust status, and quota warning state for the composer priority banner. */
	private postWorkspaceStorageState(): void {
		const snapshot = this.workspaceStorageService?.getSnapshot();
		this.postToWebview({
			type: 'syncWorkspaceStorageState',
			storageMode: snapshot?.storageMode ?? 'workspace',
			isTrusted: snapshot?.isTrusted ?? vscode.workspace.isTrusted,
			...(snapshot?.quotaWarning ? { quotaWarning: snapshot.quotaWarning } : {}),
		});
	}

	/** Sends all messages currently stored in {@link MessageStore} to the active webview. */
	private postMessagesSync(): void {
		this.postToWebview({
			type: 'syncMessages',
			messages: this.getMessageStore().getMessages(),
		});
	}

	/** Resolves ephemeral `webviewUri` previews for staged/promoted image items before sending to the webview. */
	private hydrateContextForWebview(items: readonly ContextReference[]): ContextReference[] {
		const webview = this.webviewView?.webview;
		const storage = this.workspaceStorageService;
		if (!webview || !storage) {
			return [...items];
		}
		return items.map((item) => {
			if (item.kind !== 'image' || !item.attachmentRelPath) {
				return item;
			}
			const webviewUri = storage.resolveAttachmentWebviewUri(webview, item);
			if (!webviewUri) {
				return item;
			}
			return {
				...item,
				webviewUri,
				dataUrlPreview: item.dataUrlPreview ?? webviewUri,
			};
		});
	}

	/** Sends all pending unified context references (folders, files, lines, images) to the active webview. */
	private postAttachedContextSync(conversationId?: string): void {
		const targetId = conversationId ?? this.harnessMessageHandler?.getActiveConversationId();
		const store =
			this.runtimeRegistry && targetId
				? this.runtimeRegistry.getOrCreate(targetId).contextStore
				: this.getContextStore();
		this.postToWebview({
			type: 'syncAttachedContext',
			conversationId: targetId,
			items: this.hydrateContextForWebview(store.getItems()),
		});
	}

	/** Sends all pending chat selection chunks to the active webview. */
	private postChatSelectionsSync(conversationId?: string): void {
		const targetId = conversationId ?? this.harnessMessageHandler?.getActiveConversationId();
		const store =
			this.runtimeRegistry && targetId
				? this.runtimeRegistry.getOrCreate(targetId).lineStore
				: this.getChatSelectionStore();
		this.postToWebview({
			type: 'syncChatSelections',
			conversationId: targetId,
			selections: store.getChunks(),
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
	${getConversationHistoryStyles(webview, this.extensionUri)}
</head>
<body>
	${getTopBarMarkup(this.topBarConfig)}
	${getBookmarksMarkup(this.bookmarksConfig)}
	${getConversationHistoryMarkup(this.conversationHistoryConfig)}
	${getPromptInputMarkup(this.promptInputConfig)}
	${getTopBarScript(webview, this.extensionUri, nonce, this.topBarConfig)}
	${getBookmarksScript(webview, this.extensionUri, nonce, this.bookmarksConfig)}
	${getMermaidScript(webview, this.extensionUri, nonce)}
	${getConversationHistoryScript(webview, this.extensionUri, nonce, this.conversationHistoryConfig)}
	${getPromptInputScript(webview, this.extensionUri, nonce, this.promptInputConfig)}
</body>
</html>`;
	}

	/** Generates a cryptographically random hex nonce for the webview Content Security Policy. */
	private createNonce(): string {
		return crypto.randomBytes(16).toString('hex');
	}
}
