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
import { ConversationStore } from './stateStore/conversationStore';
import { registerLauncher } from './ui/launcher';
import { openSidePanel, registerSidePanel } from './ui/sidePanel';
import { flushLogger, getLogDirectoryPath, initLogger, logger } from './utils/logger/logger';

let activeHarnessSessionManager: HarnessSessionManager | undefined;
let activeBookmarkStore: BookmarkStore | undefined;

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
	const bookmarkStore = new BookmarkStore(context);
	const conversationStore = new ConversationStore(context);
	activeBookmarkStore = bookmarkStore;
	const harnessRegistry = new HarnessRegistry(context, harnessDiagnostics);
	const harnessSessionManager = new HarnessSessionManager(
		harnessRegistry,
		conversationStore,
		harnessDiagnostics
	);
	activeHarnessSessionManager = harnessSessionManager;

	context.subscriptions.push(
		harnessDiagnostics,
		new vscode.Disposable(() => {
			void harnessSessionManager.dispose();
		})
	);

	const sidePanelProvider = registerSidePanel(context, {
		bookmarkStore,
		conversationStore,
		harnessRegistry,
		harnessSessionManager,
	});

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

	context.subscriptions.push(
		helloWorldDisposable,
		harnessLoginDisposable,
		harnessRestartDisposable,
		openLogsFolderDisposable
	);

	registerChunkSelector(context, {
		chatSelectionStore: sidePanelProvider.getChatSelectionStore(),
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

/** Flushes pending bookmark writes, terminates active harness child processes, and flushes buffered logs cleanly when VS Code deactivates Zolari. */
export async function deactivate(): Promise<void> {
	const tasks: Promise<void>[] = [];
	if (activeBookmarkStore) {
		const store = activeBookmarkStore;
		activeBookmarkStore = undefined;
		tasks.push(store.flush());
	}
	if (activeHarnessSessionManager) {
		const manager = activeHarnessSessionManager;
		activeHarnessSessionManager = undefined;
		tasks.push(manager.dispose());
	}
	await Promise.all(tasks);
	await flushLogger();
}
