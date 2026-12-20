// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as fs from 'fs/promises';
import * as vscode from 'vscode';
import { registerChunkSelector } from './chunkSelector';
import { COMMANDS, LOG_SCOPES, UI_TEXT } from './constants';
import {
	HarnessDiagnosticsChannel,
	HarnessRegistry,
	HarnessSessionManager,
	ZolariIdeMcpServer,
} from './harness';
import { BookmarkStore } from './stateStore/bookmarkStore';
import type { ConversationSearchHit } from './stateStore/conversationSearchTypes';
import { ConversationStore } from './stateStore/conversationStore';
import { escapeQuickPickCodicons } from './stateStore/conversationTitle';
import { WorkspaceStorageService } from './stateStore/storage';
import { registerLauncher } from './ui/launcher';
import { openSidePanel, registerSidePanel, type ZolariSidePanelProvider } from './ui/sidePanel';
import { registerDropZoneTreeView } from './ui/sidePanel/context';
import { flushLogger, getLogDirectoryPath, initLogger, logger } from './utils/logger/logger';

let activeHarnessSessionManager: HarnessSessionManager | undefined;
let activeBookmarkStore: BookmarkStore | undefined;
let activeConversationStore: ConversationStore | undefined;
let activeWorkspaceStorageService: WorkspaceStorageService | undefined;
let activeSidePanelProvider: ZolariSidePanelProvider | undefined;

/** Awaits a promise with a hard upper timeout bound so VS Code deactivation never hangs. */
async function raceWithTimeout(task: Promise<unknown>, timeoutMs: number): Promise<void> {
	let timer: NodeJS.Timeout | undefined;
	try {
		await Promise.race([
			task,
			new Promise<void>((resolve) => {
				timer = setTimeout(resolve, Math.max(0, timeoutMs));
			}),
		]);
	} finally {
		if (timer) {
			clearTimeout(timer);
		}
	}
}

/** Formats a compact relative age string for Command Palette QuickPick descriptions. */
function formatQuickPickAge(timestampMs: number): string {
	const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
	if (diffSec < 60) {
		return 'Just now';
	}
	const diffMin = Math.floor(diffSec / 60);
	if (diffMin < 60) {
		return `${diffMin}m ago`;
	}
	const diffHours = Math.floor(diffMin / 60);
	if (diffHours < 24) {
		return `${diffHours}h ago`;
	}
	const diffDays = Math.floor(diffHours / 24);
	return diffDays === 1 ? '1d ago' : `${diffDays}d ago`;
}

/** Opens the dynamic Command Palette QuickPick for searching and switching workspace conversations. */
async function showSearchConversationsQuickPick(
	sidePanelProvider: ZolariSidePanelProvider,
	conversationStore: ConversationStore
): Promise<void> {
	// When the History view is already open in the sidebar, route Ctrl+Alt+F directly to its search bar.
	if (sidePanelProvider.isHistoryViewVisible()) {
		sidePanelProvider.focusHistorySearch();
		return;
	}

	const searchService = sidePanelProvider.getConversationSearchService();
	if (!searchService) {
		return;
	}
	await conversationStore.initialize();

	interface ConversationQuickPickItem extends vscode.QuickPickItem {
		conversationId: string;
	}

	const renameButton: vscode.QuickInputButton = {
		iconPath: new vscode.ThemeIcon('edit'),
		tooltip: 'Rename conversation',
	};

	const quickPick = vscode.window.createQuickPick<ConversationQuickPickItem>();
	quickPick.title = 'Search Zolari Conversations';
	quickPick.placeholder = 'Search by title, message content, harness, model, or file...';
	quickPick.matchOnDescription = false;
	quickPick.matchOnDetail = false;

	const toQuickPickItem = (hit: ConversationSearchHit): ConversationQuickPickItem => {
		const safeTitle = escapeQuickPickCodicons(hit.title);
		const iconPrefix = hit.pinned ? '$(pin)' : '$(comment-discussion)';
		const activeSuffix = hit.isActive ? ' $(check)' : '';
		const descParts: string[] = [];
		if (hit.harnessDisplayName) {
			descParts.push(escapeQuickPickCodicons(hit.harnessDisplayName));
		}
		descParts.push(hit.messageCount === 1 ? '1 msg' : `${hit.messageCount} msgs`);
		descParts.push(formatQuickPickAge(hit.updatedAt));

		let detail: string | undefined;
		if (hit.matchedSnippet) {
			const rolePrefix =
				hit.matchedSnippet.role === 'user'
					? 'You: '
					: `${hit.harnessDisplayName ?? 'Assistant'}: `;
			detail = escapeQuickPickCodicons(`${rolePrefix}${hit.matchedSnippet.text}`);
		} else if (hit.matchedFile) {
			detail = escapeQuickPickCodicons(`File: ${hit.matchedFile}`);
		} else if (hit.previewText) {
			detail = escapeQuickPickCodicons(hit.previewText);
		}

		return {
			conversationId: hit.conversationId,
			label: `${iconPrefix} ${safeTitle}${activeSuffix}`,
			description: descParts.join(' · '),
			detail,
			alwaysShow: true,
			buttons: [renameButton],
		};
	};

	let seq = 0;
	let disposed = false;
	let debounceTimer: NodeJS.Timeout | undefined;

	const runSearch = async (query: string): Promise<void> => {
		const mySeq = ++seq;
		quickPick.busy = true;
		try {
			const response = await searchService.search(
				query,
				{ scope: 'all' },
				{
					activeConversationId:
						sidePanelProvider.getActiveConversationId() ??
						conversationStore.getActiveThreadId(),
					activeHarnessId: sidePanelProvider.getLastSelectedHarnessId(),
					excludedConversationIds: sidePanelProvider.getPendingDeleteConversationIds(),
				}
			);
			if (disposed || mySeq !== seq) {
				return;
			}
			quickPick.items = response.hits.map(toQuickPickItem);
		} finally {
			if (!disposed && mySeq === seq) {
				quickPick.busy = false;
			}
		}
	};

	quickPick.onDidChangeValue((value) => {
		if (debounceTimer) {
			clearTimeout(debounceTimer);
		}
		debounceTimer = setTimeout(() => {
			debounceTimer = undefined;
			void runSearch(value);
		}, 120);
	});

	quickPick.onDidAccept(async () => {
		const picked = quickPick.selectedItems[0];
		quickPick.hide();
		if (!picked) {
			return;
		}
		await openSidePanel();
		await sidePanelProvider.switchConversation(picked.conversationId);
	});

	quickPick.onDidTriggerItemButton(async (event) => {
		if (event.button === renameButton) {
			const targetId = event.item.conversationId;
			const currentValue = quickPick.value;
			await sidePanelProvider.renameConversationInteractive(targetId);
			if (!disposed) {
				void runSearch(currentValue);
			}
		}
	});

	quickPick.onDidHide(() => {
		disposed = true;
		if (debounceTimer) {
			clearTimeout(debounceTimer);
			debounceTimer = undefined;
		}
		quickPick.dispose();
	});

	quickPick.show();
	void runSearch('');
}

/**
 * Bootstraps the Zolari extension when VS Code activates it for the first time.
 * Initializes the dev logger, always-on harness diagnostics channel, persisted
 * {@link ConversationStore}, {@link HarnessRegistry}, and {@link HarnessSessionManager},
 * registers extension commands, sets up the Secondary Side Bar view, chunk selector,
 * and launcher UI, and kicks off non-blocking CLI harness auto-discovery.
 *
 * @example
 * activate(context);
 *
 * @see https://code.visualstudio.com/api/references/activation-events
 */
export function activate(context: vscode.ExtensionContext) {
	initLogger(context);
	logger.info(LOG_SCOPES.EXTENSION, 'Zolari extension activated');

	const harnessDiagnostics = new HarnessDiagnosticsChannel();
	const workspaceStorageService = new WorkspaceStorageService(context);
	activeWorkspaceStorageService = workspaceStorageService;
	const bookmarkStore = new BookmarkStore(context);
	const conversationStore = new ConversationStore(context, workspaceStorageService);
	activeBookmarkStore = bookmarkStore;
	activeConversationStore = conversationStore;
	const harnessRegistry = new HarnessRegistry(
		context,
		harnessDiagnostics,
		workspaceStorageService
	);
	const harnessSessionManager = new HarnessSessionManager(
		harnessRegistry,
		conversationStore,
		harnessDiagnostics
	);
	activeHarnessSessionManager = harnessSessionManager;

	context.subscriptions.push(harnessDiagnostics, workspaceStorageService);

	const sidePanelProvider = registerSidePanel(context, {
		bookmarkStore,
		conversationStore,
		harnessRegistry,
		harnessSessionManager,
		workspaceStorageService,
	});
	activeSidePanelProvider = sidePanelProvider;

	// Start local 127.0.0.1 HTTP MCP server exposing Zolari Bookmarks & VS Code Diagnostics.
	const ideMcpServer = new ZolariIdeMcpServer({
		bookmarkStore: sidePanelProvider.getBookmarkStore(),
		diagnostics: harnessDiagnostics,
		onBookmarksChanged: () => {
			sidePanelProvider.syncBookmarks(false);
		},
	});
	context.subscriptions.push(ideMcpServer);
	harnessSessionManager.setMcpServerProvider(() => ideMcpServer.getMcpServerConfig());
	void ideMcpServer.start().catch((error: unknown) => {
		harnessDiagnostics.warn('mcp', 'Failed to start Zolari IDE HTTP MCP server', error);
	});

	// Initialize workspace storage root and workspace.json without blocking activation.
	void workspaceStorageService.initialize().catch((error: unknown) => {
		logger.error(LOG_SCOPES.EXTENSION, 'Failed to initialize WorkspaceStorageService', error);
	});

	// Load persisted bookmarks from disk and sync the side panel without blocking activation.
	void bookmarkStore
		.initialize()
		.then(() => {
			sidePanelProvider.syncBookmarks(false);
		})
		.catch((error: unknown) => {
			logger.error(LOG_SCOPES.EXTENSION, 'Failed to initialize persisted BookmarkStore', error);
		});

	// Initialize persisted conversations and auto-discover local CLIs without blocking activation.
	void conversationStore
		.initialize()
		.then(() => harnessRegistry.discoverAll())
		.then(() => {
			sidePanelProvider.notifyHarnessDiscoveryReady();
		})
		.catch((error: unknown) => {
			harnessDiagnostics.error('extension', 'Failed during harness initialization', error);
		});

	const helloWorldDisposable = vscode.commands.registerCommand(COMMANDS.HELLO_WORLD, () => {
		vscode.window.showInformationMessage(UI_TEXT.HELLO_WORLD_MESSAGE);
	});

	const harnessLoginDisposable = vscode.commands.registerCommand(
		COMMANDS.HARNESS_LOGIN,
		async () => {
			const configs = harnessRegistry.getConfigs().filter((cfg) => cfg.enabled);
			if (configs.length === 0) {
				await harnessRegistry.reloadConfigs();
			}
			const items = harnessRegistry
				.getConfigs()
				.filter((cfg) => cfg.enabled)
				.map((cfg) => ({
					label: cfg.displayName,
					description: cfg.command,
					harnessId: cfg.id,
				}));

			const picked = await vscode.window.showQuickPick(items, {
				placeHolder: 'Select an agent harness to sign in via terminal',
			});
			if (picked) {
				await harnessRegistry.openLoginTerminal(picked.harnessId);
			}
		}
	);

	const harnessRestartDisposable = vscode.commands.registerCommand(
		COMMANDS.HARNESS_RESTART,
		async () => {
			await harnessSessionManager.restartAllSessions();
			vscode.window.showInformationMessage('Restarted Zolari agent harness sessions.');
		}
	);

	const openLogsFolderDisposable = vscode.commands.registerCommand(
		COMMANDS.OPEN_LOGS_FOLDER,
		async () => {
			const logDir = getLogDirectoryPath();
			if (!logDir) {
				vscode.window.showWarningMessage('Zolari logs directory is not initialized.');
				return;
			}
			try {
				await flushLogger();
				await fs.mkdir(logDir, { recursive: true });
				await vscode.env.openExternal(vscode.Uri.file(logDir));
			} catch (error) {
				logger.error(LOG_SCOPES.EXTENSION, 'Failed to open Zolari logs folder', () => ({
					logDir,
					error,
				}));
				vscode.window.showErrorMessage(`Failed to open Zolari logs folder: ${logDir}`);
			}
		}
	);

	const newConversationDisposable = vscode.commands.registerCommand(
		COMMANDS.NEW_CONVERSATION,
		async () => {
			await openSidePanel();
			await sidePanelProvider.createNewConversation();
		}
	);

	const searchConversationsDisposable = vscode.commands.registerCommand(
		COMMANDS.SEARCH_CONVERSATIONS,
		async () => {
			await showSearchConversationsQuickPick(sidePanelProvider, conversationStore);
		}
	);

	const renameConversationDisposable = vscode.commands.registerCommand(
		COMMANDS.RENAME_CONVERSATION,
		async (conversationId?: string) => {
			await sidePanelProvider.renameConversationInteractive(
				typeof conversationId === 'string' ? conversationId : undefined
			);
		}
	);

	const addResourceToChatDisposable = vscode.commands.registerCommand(
		COMMANDS.ADD_RESOURCE_TO_CHAT,
		async (uri?: vscode.Uri, selectedUris?: vscode.Uri[]) => {
			const targets =
				Array.isArray(selectedUris) && selectedUris.length > 0
					? selectedUris
					: uri
						? [uri]
						: vscode.window.activeTextEditor?.document.uri
							? [vscode.window.activeTextEditor.document.uri]
							: [];
			if (targets.length === 0) {
				return;
			}
			await openSidePanel();
			await sidePanelProvider.addResourceUrisToContext(targets, true);
		}
	);

	context.subscriptions.push(
		helloWorldDisposable,
		harnessLoginDisposable,
		harnessRestartDisposable,
		openLogsFolderDisposable,
		newConversationDisposable,
		searchConversationsDisposable,
		renameConversationDisposable,
		addResourceToChatDisposable
	);

	registerDropZoneTreeView(context, {
		onAttachUris: async (uris) => {
			await sidePanelProvider.addResourceUrisToContext(uris, true);
		},
		onAttachFileBytes: async (fileName, bytes) => {
			await sidePanelProvider.addDroppedFileBytesToContext(fileName, bytes, true);
		},
	});

	registerChunkSelector(context, {
		getChatSelectionStore: () => sidePanelProvider.getChatSelectionStore(),
		bookmarkStore: sidePanelProvider.getBookmarkStore(),
		onAddToChat: async (chunks) => {
			await openSidePanel();
			sidePanelProvider.addLineChunksToContext(chunks, true);
		},
		onAddToBookmarks: async () => {
			await openSidePanel();
			sidePanelProvider.syncBookmarks(true);
		},
	});
	registerLauncher(context);
}

/**
 * Executes Zolari's strict 3-phase `< 3,500 ms` shutdown sequence when VS Code deactivates:
 * 1. Synchronous state freeze & signal (0 ms): flush active deltas, mark streaming turns `'interrupted'`,
 *    cancel debounce timers, and issue non-blocking CLI child process termination.
 * 2. Parallel bounded disk flush (`2,200 ms` cap): flush conversations, bookmarks, and storage locks in `shutdownMode`.
 * 3. Process exit grace & log flush (`600 ms` cap): await child exit and flush structured logs.
 */
export async function deactivate(): Promise<void> {
	const sessionManager = activeHarnessSessionManager;
	const sidePanelProvider = activeSidePanelProvider;
	const conversationStore = activeConversationStore;
	const bookmarkStore = activeBookmarkStore;
	const storageService = activeWorkspaceStorageService;

	activeHarnessSessionManager = undefined;
	activeSidePanelProvider = undefined;
	activeConversationStore = undefined;
	activeBookmarkStore = undefined;
	activeWorkspaceStorageService = undefined;

	// Phase 1: Synchronous state freeze & non-blocking process kill.
	sessionManager?.prepareShutdownSync();
	sidePanelProvider?.flushPersistenceSync();

	// Phase 2: Parallel bounded disk flush (2,200 ms cap).
	const flushTasks: Promise<unknown>[] = [];
	if (conversationStore) {
		flushTasks.push(conversationStore.flush({ shutdownMode: true }));
	}
	if (bookmarkStore) {
		flushTasks.push(bookmarkStore.flush());
	}
	if (storageService) {
		flushTasks.push(storageService.flush({ shutdownMode: true }));
	}
	if (flushTasks.length > 0) {
		await raceWithTimeout(Promise.allSettled(flushTasks), 2_200);
	}

	// Phase 3: Process exit grace & log flush (600 ms cap).
	const exitTasks: Promise<unknown>[] = [flushLogger()];
	if (sessionManager) {
		exitTasks.push(sessionManager.awaitProcessExit(500));
	}
	await raceWithTimeout(Promise.allSettled(exitTasks), 600);
	conversationStore?.dispose();
}
