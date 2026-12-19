import * as vscode from 'vscode';
import { LOG_SCOPES, SIDE_PANEL } from '../../constants';
import type { HarnessRegistry, HarnessSessionManager } from '../../harness';
import { BookmarkStore } from '../../stateStore/bookmarkStore';
import type { ConversationStore } from '../../stateStore/conversationStore';
import { LineStore } from '../../stateStore/lineStore';
import { MessageStore } from '../../stateStore/messageStore';
import type { WorkspaceStorageService } from '../../stateStore/storage';
import { logger } from '../../utils/logger/logger';
import { SidePanelHarnessServices, ZolariSidePanelProvider } from './sidePanelProvider';

export const SIDE_PANEL_CONTAINER_ID = SIDE_PANEL.CONTAINER_ID;
export const SIDE_PANEL_VIEW_ID = SIDE_PANEL.VIEW_ID;
export const SIDE_PANEL_FOCUS_COMMAND = SIDE_PANEL.FOCUS_COMMAND;
export const SIDE_PANEL_CLOSE_COMMAND = SIDE_PANEL.CLOSE_COMMAND;

let activeSidePanelProvider: ZolariSidePanelProvider | undefined;

export interface SidePanelOptions {
	chatSelectionStore?: LineStore;
	bookmarkStore?: BookmarkStore;
	conversationStore?: ConversationStore;
	harnessRegistry?: HarnessRegistry;
	harnessSessionManager?: HarnessSessionManager;
	workspaceStorageService?: WorkspaceStorageService;
}

export { BookmarkItem, BookmarkStore } from '../../stateStore/bookmarkStore';
export {
	ContextReference,
	ContextReferenceKind,
	ContextStore,
	FileContextReference,
	FolderContextReference,
	InlineMentionSpan,
	LinesContextReference,
} from '../../stateStore/context';
export { LineStore, SelectedLineChunk } from '../../stateStore/lineStore';
export { MessageStore, PromptOptionValue, UserMessage } from '../../stateStore/messageStore';
export {
	BookmarksConfig,
	DEFAULT_BOOKMARKS_CONFIG,
} from './components/bookmarks';
export {
	DEFAULT_PROMPT_INPUT_CONFIG,
	PromptHeaderHint,
	PromptInputConfig,
	PromptOptionItem,
	PromptOptionVariant,
} from './components/promptInput';
export {
	DEFAULT_TOP_BAR_CONFIG,
	TopBarConfig,
	TopBarItem,
	TopBarItemVariant,
} from './components/topBar';
export { SidePanelHarnessServices, ZolariSidePanelProvider } from './sidePanelProvider';

/**
 * Registers the Zolari Secondary Side Bar webview provider with a session-scoped
 * {@link MessageStore} and optional {@link LineStore} / {@link BookmarkStore} instances via
 * `vscode.window.registerWebviewViewProvider` with `retainContextWhenHidden` enabled
 * so UI state persists across tab switches. Attaches the registration disposable to
 * `context.subscriptions` for automatic cleanup on unload.
 *
 * @example
 * const provider = registerSidePanel(context);
 */
export function registerSidePanel(
	context: vscode.ExtensionContext,
	options: SidePanelOptions = {}
): ZolariSidePanelProvider {
	const messageStore = new MessageStore();
	const harnessServices: SidePanelHarnessServices | undefined =
		options.conversationStore && options.harnessRegistry && options.harnessSessionManager
			? {
					conversationStore: options.conversationStore,
					harnessRegistry: options.harnessRegistry,
					harnessSessionManager: options.harnessSessionManager,
					workspaceStorageService: options.workspaceStorageService,
					storageUri: context.storageUri,
				}
			: undefined;
	const bookmarkStore = options.bookmarkStore ?? new BookmarkStore(context);
	const provider = new ZolariSidePanelProvider(
		context.extensionUri,
		messageStore,
		undefined,
		undefined,
		options.chatSelectionStore,
		bookmarkStore,
		undefined,
		undefined,
		harnessServices
	);

	const providerDisposable = vscode.window.registerWebviewViewProvider(
		SIDE_PANEL_VIEW_ID,
		provider,
		{
			webviewOptions: {
				retainContextWhenHidden: true,
			},
		}
	);

	activeSidePanelProvider = provider;

	context.subscriptions.push(providerDisposable, provider, {
		dispose: () => {
			if (activeSidePanelProvider === provider) {
				activeSidePanelProvider = undefined;
			}
		},
	});
	logger.debug(LOG_SCOPES.SIDE_PANEL, 'Registered Zolari side panel provider', () => ({
		containerId: SIDE_PANEL_CONTAINER_ID,
		viewId: SIDE_PANEL_VIEW_ID,
	}));

	return provider;
}

/** Opens VS Code's Secondary Side Bar if collapsed and focuses the Zolari view tab. */
export async function openSidePanel(): Promise<void> {
	logger.debug(LOG_SCOPES.SIDE_PANEL, 'Opening Zolari side panel', () => ({
		command: SIDE_PANEL_FOCUS_COMMAND,
	}));
	await vscode.commands.executeCommand(SIDE_PANEL_FOCUS_COMMAND);
}

/** Closes VS Code's Secondary Side Bar hosting the Zolari view. */
export async function closeSidePanel(): Promise<void> {
	logger.debug(LOG_SCOPES.SIDE_PANEL, 'Closing Zolari side panel', () => ({
		command: SIDE_PANEL_CLOSE_COMMAND,
	}));
	await vscode.commands.executeCommand(SIDE_PANEL_CLOSE_COMMAND);
}

/**
 * Toggles the Zolari Secondary Side Bar view: closes the Secondary Side Bar when
 * Zolari is currently visible, otherwise opens and focuses the Zolari view.
 */
export async function toggleSidePanel(): Promise<void> {
	if (activeSidePanelProvider?.isVisible()) {
		await closeSidePanel();
		return;
	}

	await openSidePanel();
}
