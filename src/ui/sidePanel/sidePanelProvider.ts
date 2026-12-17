import * as crypto from 'crypto';
import * as vscode from 'vscode';
import { LOG_SCOPES, SIDE_PANEL, TOP_BAR_ITEM_IDS } from '../../constants';
import { BookmarkStore } from '../../stateStore/bookmarkStore';
import { LineStore } from '../../stateStore/lineStore';
import { MessageStore } from '../../stateStore/messageStore';
import { logger } from '../../utils/logger/logger';
import { handleBookmarksWebviewMessage } from './bookmarksMessageHandler';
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

export class ZolariSidePanelProvider implements vscode.WebviewViewProvider {
	/** Extension root URI used to scope webview local resource access. */
	private readonly extensionUri: vscode.Uri;

	/** Session-scoped store collecting messages submitted from the side panel. */
	private readonly messageStore: MessageStore;

	/** Session-scoped store holding editor selections attached to the chat composer. */
	private readonly chatSelectionStore: LineStore;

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

	/** Initializes the side panel provider with stores and optional UI configs. */
	public constructor(
		extensionUri: vscode.Uri,
		messageStore: MessageStore,
		promptInputConfig: PromptInputConfig = DEFAULT_PROMPT_INPUT_CONFIG,
		topBarConfig: TopBarConfig = DEFAULT_TOP_BAR_CONFIG,
		chatSelectionStore: LineStore = new LineStore(),
		bookmarkStore: BookmarkStore = new BookmarkStore(),
		bookmarksConfig: BookmarksConfig = DEFAULT_BOOKMARKS_CONFIG
	) {
		this.extensionUri = extensionUri;
		this.messageStore = messageStore;
		this.chatSelectionStore = chatSelectionStore;
		this.bookmarkStore = bookmarkStore;
		this.promptInputConfig = promptInputConfig;
		this.topBarConfig = topBarConfig;
		this.bookmarksConfig = bookmarksConfig;
	}

	/** Returns the session-scoped message store backing this side panel. */
	public getMessageStore(): MessageStore {
		return this.messageStore;
	}

	/** Returns the session-scoped store holding pending chat selection chips. */
	public getChatSelectionStore(): LineStore {
		return this.chatSelectionStore;
	}

	/** Returns the session-scoped store holding bookmarked line chunks. */
	public getBookmarkStore(): BookmarkStore {
		return this.bookmarkStore;
	}

	/** Switches to the Chat tab and syncs attached selection chips to the webview. */
	public syncChatSelections(focusChatTab = true): void {
		if (focusChatTab) {
			this.setTopBarActiveItem(TOP_BAR_ITEM_IDS.CHAT, 'hidden');
		}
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

		webviewView.webview.options = {
			enableScripts: true,
			localResourceRoots: [this.extensionUri],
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

		switch (message.type) {
			case 'ready': {
				this.postMessagesSync();
				this.postChatSelectionsSync();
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
				const attachedSelections = this.chatSelectionStore.getChunks();
				const storedMessage = this.messageStore.addMessage(
					trimmedText,
					message.selectedOptions,
					attachedSelections
				);
				if (attachedSelections.length > 0) {
					this.chatSelectionStore.clearChunks();
					this.postChatSelectionsSync();
				}
				logger.info(LOG_SCOPES.SIDE_PANEL, 'Stored side panel message', {
					id: storedMessage.id,
					text: storedMessage.text,
					totalMessages: this.messageStore.getMessages().length,
					selectedOptions: storedMessage.selectedOptions,
					attachedSelectionsCount: attachedSelections.length,
				});
				this.postToWebview({ type: 'messageAdded', message: storedMessage });
				break;
			}
			case 'removeChatSelection': {
				if (this.chatSelectionStore.removeChunk(message.chunkId)) {
					this.postChatSelectionsSync();
				}
				break;
			}
			case 'openSelection': {
				void this.openSelectionInEditor(message.fileName, message.startLine, message.endLine);
				break;
			}
			case 'optionAction': {
				logger.debug(LOG_SCOPES.SIDE_PANEL, 'Side panel option action', {
					optionId: message.optionId,
					value: message.value,
				});
				break;
			}
			case 'topBarAction': {
				this.syncTopBarItemState(message.actionId, message.active, message.bookmarksMode);
				logger.debug(LOG_SCOPES.SIDE_PANEL, 'Side panel top bar action', {
					actionId: message.actionId,
					active: message.active,
					bookmarksMode: this.bookmarksViewMode,
				});
				break;
			}
			default: {
				handleBookmarksWebviewMessage(message, {
					bookmarkStore: this.bookmarkStore,
					chatSelectionStore: this.chatSelectionStore,
					syncBookmarks: () => this.postBookmarksSync(),
					syncChatSelections: (focusChatTab) => this.syncChatSelections(focusChatTab),
					shouldFocusChatOnAdd: () => this.bookmarksViewMode === 'full',
					openFileInEditor: (fileName) => this.openFileInEditor(fileName),
				});
				break;
			}
		}
	}

	/** Opens the target file in VS Code without altering its selection range. */
	private async openFileInEditor(fileName: string): Promise<void> {
		try {
			const document = await vscode.workspace.openTextDocument(vscode.Uri.file(fileName));
			await vscode.window.showTextDocument(document, { preview: false });
		} catch (error) {
			logger.error(LOG_SCOPES.SIDE_PANEL, 'Failed to open file in editor', {
				fileName,
				error,
			});
			vscode.window.showErrorMessage(`Unable to open ${fileName}.`);
		}
	}

	/** Opens the target file in VS Code and highlights the 1-based line range. */
	private async openSelectionInEditor(
		fileName: string,
		startLine: number,
		endLine: number
	): Promise<void> {
		try {
			const document = await vscode.workspace.openTextDocument(vscode.Uri.file(fileName));
			const editor = await vscode.window.showTextDocument(document, { preview: false });
			const startIdx = Math.max(0, Math.min(startLine - 1, document.lineCount - 1));
			const endIdx = Math.max(startIdx, Math.min(endLine - 1, document.lineCount - 1));
			const endChar = document.lineAt(endIdx).text.length;
			const range = new vscode.Range(startIdx, 0, endIdx, endChar);
			editor.selection = new vscode.Selection(range.start, range.end);
			editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
		} catch (error) {
			logger.error(LOG_SCOPES.SIDE_PANEL, 'Failed to open selection in editor', {
				fileName,
				startLine,
				endLine,
				error,
			});
			vscode.window.showErrorMessage(`Unable to open ${fileName}.`);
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
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';" />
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
	${getBookmarksStyles(webview, this.extensionUri)}
</head>
<body>
	${getTopBarMarkup(this.topBarConfig)}
	${getBookmarksMarkup(this.bookmarksConfig)}
	${getPromptInputMarkup(this.promptInputConfig)}
	${getTopBarScript(webview, this.extensionUri, nonce, this.topBarConfig)}
	${getBookmarksScript(webview, this.extensionUri, nonce, this.bookmarksConfig)}
	${getPromptInputScript(webview, this.extensionUri, nonce, this.promptInputConfig)}
</body>
</html>`;
	}

	/** Generates a cryptographically random hex nonce for the webview Content Security Policy. */
	private createNonce(): string {
		return crypto.randomBytes(16).toString('hex');
	}
}
