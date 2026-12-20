import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
	HarnessDiagnosticsChannel,
	HarnessRegistry,
	HarnessSessionManager,
} from '../../../harness';
import { BookmarkStore, type BookmarkCategory, type BookmarkItem } from '../../../stateStore/bookmarkStore';
import { ConversationStore } from '../../../stateStore/conversationStore';
import { MessageStore } from '../../../stateStore/messageStore';
import { WorkspaceStorageService } from '../../../stateStore/storage';
import type { HarnessStateSnapshot } from '../../../ui/sidePanel/components/promptInput/config';
import { ZolariSidePanelProvider } from '../../../ui/sidePanel/sidePanelProvider';
import {
	loadIntegrationTestProperties,
	resolveRepoRoot,
	type IntegrationTestProperties,
} from '../config/loadProperties';
import { createIntegrationTestLogger, type IntegrationTestLogger } from './testLogger';
import { createTestWebviewBridge, type TestWebviewBridge } from './webviewBridge';

/** Record of a single random file/line selection executed during the workflow. */
export interface SelectedFileRangeRecord {
	iteration: number;
	filePath: string;
	startLine: number;
	endLine: number;
	selectedLineCount: number;
	addedToBookmark: boolean;
	addedToChat: boolean;
	bookmarkId?: string;
}

/** Active working harness and selected options determined during Step 6. */
export interface WorkingHarnessSelection {
	harnessId: string;
	modeId?: string;
	modelId?: string;
	effortId?: string;
	probeResponsePreview?: string;
}

/** Shared mutable workflow state passed between segregated integration steps. */
export interface IntegrationWorkflowState {
	initialHarnessSnapshot?: HarnessStateSnapshot;
	createdCategory?: BookmarkCategory;
	selectedFileRanges: SelectedFileRangeRecord[];
	addedBookmarks: BookmarkItem[];
	workingHarness?: WorkingHarnessSelection;
	lastAssistantResponse?: string;
}

/** Shared runtime context passed into every segregated integration test step. */
export interface IntegrationTestContext {
	readonly repoRoot: string;
	readonly tempDir: string;
	readonly properties: IntegrationTestProperties;
	readonly logger: IntegrationTestLogger;
	readonly extensionContext: vscode.ExtensionContext;
	readonly harnessDiagnostics: HarnessDiagnosticsChannel;
	readonly workspaceStorageService: WorkspaceStorageService;
	readonly conversationStore: ConversationStore;
	readonly bookmarkStore: BookmarkStore;
	readonly messageStore: MessageStore;
	readonly harnessRegistry: HarnessRegistry;
	readonly harnessSessionManager: HarnessSessionManager;
	readonly sidePanelProvider: ZolariSidePanelProvider;
	readonly bridge: TestWebviewBridge;
	readonly state: IntegrationWorkflowState;
}

/** Creates an in-memory `vscode.Memento` double for isolated integration tests. */
function createMemoryMemento(): vscode.Memento {
	const store = new Map<string, unknown>();
	return {
		keys: () => [...store.keys()],
		get<T>(key: string, defaultValue?: T): T | undefined {
			return store.has(key) ? (store.get(key) as T) : defaultValue;
		},
		async update(key: string, value: unknown): Promise<void> {
			if (value === undefined) {
				store.delete(key);
			} else {
				store.set(key, value);
			}
		},
	};
}

/** Creates an isolated `vscode.ExtensionContext` backed by a temporary storage directory. */
function createIsolatedExtensionContext(
	tempDir: string,
	repoRoot: string
): vscode.ExtensionContext {
	const storageUri = vscode.Uri.file(path.join(tempDir, 'workspace-storage'));
	const globalStorageUri = vscode.Uri.file(path.join(tempDir, 'global-storage'));
	const extensionUri = vscode.Uri.file(repoRoot);
	const subscriptions: vscode.Disposable[] = [];
	const workspaceState = createMemoryMemento();
	const globalState = Object.assign(createMemoryMemento(), {
		setKeysForSync: (_keys: readonly string[]) => undefined,
	});

	return {
		subscriptions,
		workspaceState,
		globalState,
		extensionUri,
		extensionPath: extensionUri.fsPath,
		storageUri,
		globalStorageUri,
		logUri: vscode.Uri.file(path.join(tempDir, 'logs')),
		extensionMode: vscode.ExtensionMode.Test,
	} as unknown as vscode.ExtensionContext;
}

/**
 * Bootstraps an isolated `IntegrationTestContext` with properties, structured logger,
 * stores, harness services, side panel provider, and webview IPC bridge.
 */
export async function createIntegrationTestContext(
	suiteSlug = 'bookmarks-context-workflow',
	customPropertiesPath?: string
): Promise<IntegrationTestContext> {
	const repoRoot = resolveRepoRoot();
	const properties = await loadIntegrationTestProperties(customPropertiesPath);
	const logger = await createIntegrationTestLogger(repoRoot, suiteSlug);

	logger.info('Setup', 'Loaded integration test properties', {
		propertiesFilePath: properties.propertiesFilePath,
		workspacePath: properties.workspacePath,
		workspacePathSource: properties.workspacePathSource,
		randomFileCount: properties.randomFileCount,
		categoryName: properties.categoryName,
		promptMessage: properties.promptMessage,
		preferredHarness: properties.preferredHarness ?? null,
		preferredModel: properties.preferredModel ?? null,
	});

	if (properties.workspacePathSource === 'repo-root-fallback') {
		logger.warn(
			'Setup',
			'workspacePath is not configured in integrationTest.properties; falling back to repository root',
			{ propertiesFilePath: properties.propertiesFilePath, workspacePath: properties.workspacePath }
		);
	}

	const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zolari-int-workflow-'));
	const extensionContext = createIsolatedExtensionContext(tempDir, repoRoot);

	const harnessDiagnostics = new HarnessDiagnosticsChannel();
	const workspaceStorageService = new WorkspaceStorageService(extensionContext);
	const conversationStore = new ConversationStore(extensionContext, workspaceStorageService);
	const bookmarkStore = new BookmarkStore(extensionContext);
	const messageStore = new MessageStore();
	const harnessRegistry = new HarnessRegistry(extensionContext, harnessDiagnostics);
	const harnessSessionManager = new HarnessSessionManager(
		harnessRegistry,
		conversationStore,
		harnessDiagnostics
	);

	const sidePanelProvider = new ZolariSidePanelProvider(
		extensionContext.extensionUri,
		messageStore,
		undefined,
		undefined,
		undefined,
		bookmarkStore,
		undefined,
		undefined,
		{
			conversationStore,
			harnessRegistry,
			harnessSessionManager,
			workspaceStorageService,
			storageUri: extensionContext.storageUri,
			registerDiffProvider: false,
		}
	);

	await workspaceStorageService.initialize();
	await bookmarkStore.initialize();
	await conversationStore.initialize();
	await harnessRegistry.discoverAll();

	const bridge = createTestWebviewBridge();

	return {
		repoRoot,
		tempDir,
		properties,
		logger,
		extensionContext,
		harnessDiagnostics,
		workspaceStorageService,
		conversationStore,
		bookmarkStore,
		messageStore,
		harnessRegistry,
		harnessSessionManager,
		sidePanelProvider,
		bridge,
		state: {
			selectedFileRanges: [],
			addedBookmarks: [],
		},
	};
}

/** Disposes all resources created for an `IntegrationTestContext` and flushes its log file. */
export async function disposeIntegrationTestContext(
	ctx: IntegrationTestContext | undefined
): Promise<void> {
	if (!ctx) {
		return;
	}

	try {
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
	} catch {
		// Ignore editor cleanup errors during teardown.
	}

	ctx.logger.info('Teardown', 'Integration test teardown complete', {
		logFile: ctx.logger.filePath,
	});
	await ctx.logger.flush();

	ctx.bridge.dispose();
	ctx.sidePanelProvider.dispose();
	await ctx.harnessSessionManager.dispose();
	ctx.conversationStore.dispose();
	ctx.workspaceStorageService.dispose();
	ctx.harnessDiagnostics.dispose();
	await fs.rm(ctx.tempDir, { recursive: true, force: true });
}
