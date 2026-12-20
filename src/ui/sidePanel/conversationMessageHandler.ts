import * as vscode from 'vscode';
import { LOG_SCOPES } from '../../constants';
import type { HarnessId, HarnessRegistry, HarnessSessionManager } from '../../harness';
import type { ConversationRuntimeRegistry } from '../../stateStore/conversationRuntimeRegistry';
import { isSubstantiveMessage } from '../../stateStore/conversationSerializer';
import type { ConversationStore } from '../../stateStore/conversationStore';
import {
	escapeQuickPickCodicons,
	MAX_CONVERSATION_TITLE_LENGTH,
	sanitizeConversationTitle,
	validateConversationTitle,
} from '../../stateStore/conversationTitle';
import type { ConversationThreadMetadataV2 } from '../../stateStore/storage';
import { logger } from '../../utils/logger/logger';
import type { ConversationSearchService } from './conversationSearchService';
import type {
	BackgroundConversationSummary,
	ConversationHistoryExtensionToWebviewMessage,
	ConversationHistoryWebviewToExtensionMessage,
	ConversationSummaryView,
} from './components/conversationHistory/config';
import type { ExtensionToWebviewMessage } from './components/promptInput/config';
import type {
	TopBarConversationMeta,
	TopBarExtensionToWebviewMessage,
} from './components/topBar/config';
import type { HarnessMessageHandler } from './harnessMessageHandler';

const SOFT_DELETE_UNDO_MS = 5_000;

type OutboundConversationMessage =
	| ConversationHistoryExtensionToWebviewMessage
	| TopBarExtensionToWebviewMessage
	| ExtensionToWebviewMessage;

/** Host dependencies required by {@link ConversationMessageHandler}. */
export interface ConversationMessageHandlerDeps {
	conversationStore: ConversationStore;
	runtimeRegistry: ConversationRuntimeRegistry;
	harnessRegistry: HarnessRegistry;
	harnessSessionManager: HarnessSessionManager;
	harnessMessageHandler: HarnessMessageHandler;
	searchService?: ConversationSearchService;
	postToWebview: (message: OutboundConversationMessage) => void;
	/** Switches the side panel back to Chat view (optionally preserving Bookmarks Split Mode). */
	ensureChatVisible: (preserveBookmarksSplit?: boolean) => void;
}

interface PendingSoftDelete {
	conversationId: string;
	title: string;
	timer: NodeJS.Timeout;
}

/**
 * Handles multi-conversation CRUD, atomic switching, smart empty-draft reuse,
 * pinning, renaming, soft-delete Undo buffering, and live background activity
 * summaries for both the Conversation History view and the Top Bar.
 */
export class ConversationMessageHandler implements vscode.Disposable {
	private readonly deps: ConversationMessageHandlerDeps;
	private readonly pendingDeletes = new Map<string, PendingSoftDelete>();
	private switchGeneration = 0;

	public constructor(deps: ConversationMessageHandlerDeps) {
		this.deps = deps;
	}

	/** Routes conversation-history webview IPC messages; returns `true` when handled. */
	public handleWebviewMessage(message: ConversationHistoryWebviewToExtensionMessage): boolean {
		switch (message.type) {
			case 'listConversations': {
				void this.syncConversationList(message.includeArchived === true);
				return true;
			}
			case 'searchConversations': {
				if (
					typeof message.requestId === 'number' &&
					typeof message.query === 'string'
				) {
					void this.handleSearchConversations(
						message.requestId,
						message.query,
						message.filters
					);
				}
				return true;
			}
			case 'createConversation': {
				void this.handleCreateConversation(message.harnessId as HarnessId | undefined);
				return true;
			}
			case 'switchConversation': {
				void this.handleSwitchConversation(message.conversationId);
				return true;
			}
			case 'deleteConversation': {
				void this.handleDeleteConversation(message.conversationId, message.force === true);
				return true;
			}
			case 'undoDeleteConversation': {
				void this.handleUndoDeleteConversation(message.conversationId);
				return true;
			}
			case 'togglePinConversation': {
				void this.handleTogglePinConversation(message.conversationId, message.pinned);
				return true;
			}
			case 'renameConversation': {
				void this.handleRenameConversation(message.conversationId, message.title);
				return true;
			}
			case 'requestRenameConversation': {
				void this.handleRequestRenameConversation(message.conversationId);
				return true;
			}
			default:
				return false;
		}
	}

	/**
	 * Creates a new conversation thread or reuses the active thread if it is already
	 * a clean empty draft (`substantiveCount === 0 && !activeTurn && context === 0 && titleSource === 'default'`).
	 */
	public async handleCreateConversation(requestedHarnessId?: HarnessId): Promise<void> {
		await this.deps.conversationStore.initialize();
		const activeId =
			this.deps.harnessMessageHandler.getActiveConversationId() ??
			this.deps.conversationStore.getActiveThreadId();

		if (activeId && !this.pendingDeletes.has(activeId)) {
			const meta = this.deps.conversationStore.getThreadMetadata(activeId);
			const runtime = this.deps.runtimeRegistry.get(activeId);
			const substantiveCount = runtime
				? runtime.messageStore.getMessages().filter(isSubstantiveMessage).length
				: (meta?.messageCount ?? 0);
			const isEmptyDraft =
				meta !== undefined &&
				substantiveCount === 0 &&
				!runtime?.activeTurn &&
				(runtime?.contextStore.getItems().length ?? 0) === 0 &&
				meta.titleSource === 'default';

			if (isEmptyDraft) {
				this.deps.ensureChatVisible(true);
				this.deps.postToWebview({ type: 'focusPromptInput', pulse: true });
				this.postTopBarMeta();
				return;
			}
		}

		const inheritedHarnessId =
			requestedHarnessId ?? this.deps.harnessMessageHandler.getLastSelectedHarnessId();
		const thread = await this.deps.conversationStore.createThread({
			harnessId: inheritedHarnessId,
		});
		const runtime = this.deps.runtimeRegistry.getOrCreate(thread.id);
		if (inheritedHarnessId) {
			runtime.selectedHarnessId = inheritedHarnessId;
		}
		runtime.messagesHydrated = true;

		this.deps.ensureChatVisible(true);
		const gen = this.nextSwitchGeneration();
		await this.deps.harnessMessageHandler.activateConversation(thread.id, gen);
		this.deps.postToWebview({ type: 'focusPromptInput', pulse: false });
		await this.syncConversationList();
	}

	/** Switches the active conversation to `conversationId` under a monotonic `switchGeneration`. */
	public async handleSwitchConversation(conversationId: string): Promise<void> {
		if (!conversationId || this.pendingDeletes.has(conversationId)) {
			return;
		}
		await this.deps.conversationStore.initialize();
		const switched = await this.deps.conversationStore.setActiveThread(conversationId);
		if (!switched) {
			await this.syncConversationList();
			return;
		}
		this.deps.ensureChatVisible(false);
		const gen = this.nextSwitchGeneration();
		await this.deps.harnessMessageHandler.activateConversation(conversationId, gen);
		await this.syncConversationList();
	}

	/**
	 * Deletes a conversation thread.
	 * - Actively streaming or approval-blocked threads require confirmation (`force` or modal).
	 * - Idle threads enter a 5-second soft-delete Undo window before permanent deletion.
	 */
	public async handleDeleteConversation(
		conversationId: string,
		force = false
	): Promise<void> {
		if (!conversationId || this.pendingDeletes.has(conversationId)) {
			return;
		}
		await this.deps.conversationStore.initialize();
		const meta = this.deps.conversationStore.getThreadMetadata(conversationId);
		if (!meta) {
			return;
		}

		const runtime = this.deps.runtimeRegistry.get(conversationId);
		const isBusy =
			runtime?.activeTurn !== undefined ||
			this.deps.runtimeRegistry.hasPendingInteraction(conversationId);

		if (isBusy && !force) {
			const confirmed = await vscode.window.showWarningMessage(
				`Conversation "${meta.title}" is currently active. Stop and delete it permanently?`,
				{ modal: true },
				'Stop & Delete'
			);
			if (confirmed !== 'Stop & Delete') {
				return;
			}
		}

		this.deps.harnessMessageHandler.cancelPersistenceTimers(conversationId);
		const wasActive =
			this.deps.harnessMessageHandler.getActiveConversationId() === conversationId;

		if (isBusy || force) {
			await this.commitPermanentDelete(conversationId);
			if (wasActive) {
				await this.activateFallbackConversation(conversationId);
			}
			this.deps.postToWebview({
				type: 'conversationDeleted',
				conversationId,
				title: meta.title,
				canUndo: false,
			});
			await this.syncConversationList();
			return;
		}

		// Soft-delete idle thread with 5-second Undo buffer.
		const timer = setTimeout(() => {
			this.pendingDeletes.delete(conversationId);
			void this.commitPermanentDelete(conversationId).then(() => this.syncConversationList());
		}, SOFT_DELETE_UNDO_MS);

		this.pendingDeletes.set(conversationId, {
			conversationId,
			title: meta.title,
			timer,
		});

		if (wasActive) {
			await this.activateFallbackConversation(conversationId);
		}

		this.deps.postToWebview({
			type: 'conversationDeleted',
			conversationId,
			title: meta.title,
			canUndo: true,
			undoTimeoutMs: SOFT_DELETE_UNDO_MS,
		});
		await this.syncConversationList();
	}

	/** Cancels a pending soft-delete within the Undo window and restores the thread in History. */
	public async handleUndoDeleteConversation(conversationId: string): Promise<void> {
		const pending = this.pendingDeletes.get(conversationId);
		if (!pending) {
			return;
		}
		clearTimeout(pending.timer);
		this.pendingDeletes.delete(conversationId);
		await this.syncConversationList();
	}

	/** Pins or unpins a conversation thread and refreshes History ordering. */
	public async handleTogglePinConversation(
		conversationId: string,
		pinned: boolean
	): Promise<void> {
		if (!conversationId || this.pendingDeletes.has(conversationId)) {
			return;
		}
		await this.deps.conversationStore.updateThreadMetadata(conversationId, { pinned });
		await this.syncConversationList();
	}

	/** Returns the set of conversation IDs currently inside their 5-second soft-delete Undo window. */
	public getPendingDeleteIds(): ReadonlySet<string> {
		return new Set(this.pendingDeletes.keys());
	}

	/** Executes a ranked conversation search and posts `conversationSearchResults` to the webview. */
	public async handleSearchConversations(
		requestId: number,
		query: string,
		filters?: import('../../stateStore/conversationSearchTypes').ConversationSearchFilters
	): Promise<void> {
		if (!this.deps.searchService) {
			return;
		}
		await this.deps.conversationStore.initialize();
		const activeId =
			this.deps.harnessMessageHandler.getActiveConversationId() ??
			this.deps.conversationStore.getActiveThreadId();
		const activeHarnessId = this.deps.harnessMessageHandler.getLastSelectedHarnessId();
		const response = await this.deps.searchService.search(query, filters, {
			activeConversationId: activeId,
			activeHarnessId,
			excludedConversationIds: new Set(this.pendingDeletes.keys()),
		});
		this.deps.postToWebview({
			type: 'conversationSearchResults',
			requestId,
			query: response.query,
			hits: response.hits,
			totalMatches: response.totalMatches,
		});
	}

	/** Executes a built-in Zolari local slash command (e.g. `/rename [new title]`). */
	public async handleExecuteLocalSlashCommand(
		command: string,
		args: string,
		conversationId?: string
	): Promise<void> {
		if (command !== 'rename') {
			return;
		}
		await this.deps.conversationStore.initialize();
		let targetId =
			conversationId ??
			this.deps.harnessMessageHandler.getActiveConversationId() ??
			this.deps.conversationStore.getActiveThreadId();

		if (!targetId || this.pendingDeletes.has(targetId)) {
			const created = await this.deps.conversationStore.getOrCreateActiveThread(
				this.deps.harnessMessageHandler.getLastSelectedHarnessId()
			);
			targetId = created.id;
		}

		const trimmedArgs = args.trim();
		if (!trimmedArgs) {
			await this.handleRequestRenameConversation(targetId, true);
			return;
		}

		const sanitized = sanitizeConversationTitle(trimmedArgs);
		if (!sanitized) {
			this.deps.postToWebview({
				type: 'localCommandFeedback',
				conversationId: targetId,
				level: 'warning',
				text: 'Conversation title cannot be empty.',
			});
			return;
		}

		await this.handleRenameConversation(targetId, trimmedArgs, true);
	}

	/**
	 * Opens a VS Code input box to rename the target or active conversation.
	 * When no active conversation exists (e.g. Command Palette on a fresh workspace),
	 * prompts the user to pick a conversation first.
	 */
	public async handleRequestRenameConversation(
		conversationId?: string,
		emitFeedback = false
	): Promise<void> {
		await this.deps.conversationStore.initialize();
		let targetId =
			conversationId ??
			this.deps.harnessMessageHandler.getActiveConversationId() ??
			this.deps.conversationStore.getActiveThreadId();

		if (!targetId || this.pendingDeletes.has(targetId)) {
			const available = this.deps.conversationStore
				.listThreadMetadata({ includeArchived: false })
				.filter((m) => !this.pendingDeletes.has(m.id));
			if (available.length === 0) {
				void vscode.window.showInformationMessage(
					'No Zolari conversations to rename yet.'
				);
				return;
			}
			const picked = await vscode.window.showQuickPick(
				available.map((m) => ({
					label: escapeQuickPickCodicons(m.title),
					description: `${m.messageCount} ${m.messageCount === 1 ? 'msg' : 'msgs'}`,
					conversationId: m.id,
				})),
				{
					title: 'Rename Zolari Conversation',
					placeHolder: 'Select a conversation to rename',
				}
			);
			if (!picked) {
				return;
			}
			targetId = picked.conversationId;
		}

		const meta = this.deps.conversationStore.getThreadMetadata(targetId);
		if (!meta) {
			return;
		}
		const nextTitle = await vscode.window.showInputBox({
			title: 'Rename Zolari Conversation',
			prompt: 'Enter a new title for this conversation',
			value: meta.title,
			valueSelection: [0, meta.title.length],
			ignoreFocusOut: false,
			validateInput: (val) => validateConversationTitle(val),
		});
		if (nextTitle === undefined) {
			return;
		}
		await this.handleRenameConversation(targetId, nextTitle, emitFeedback);
	}

	/** Applies a manual rename to a conversation thread and syncs History + TopBar. */
	public async handleRenameConversation(
		conversationId: string | undefined,
		rawTitle: string,
		emitFeedback = false
	): Promise<void> {
		if (typeof rawTitle !== 'string') {
			return;
		}
		await this.deps.conversationStore.initialize();
		const targetId =
			conversationId ??
			this.deps.harnessMessageHandler.getActiveConversationId() ??
			this.deps.conversationStore.getActiveThreadId();
		if (!targetId || this.pendingDeletes.has(targetId)) {
			return;
		}
		const sanitized = sanitizeConversationTitle(rawTitle);
		if (!sanitized) {
			if (emitFeedback) {
				this.deps.postToWebview({
					type: 'localCommandFeedback',
					conversationId: targetId,
					level: 'warning',
					text: 'Conversation title cannot be empty.',
				});
			}
			return;
		}
		const updated = await this.deps.conversationStore.renameThread(targetId, sanitized);
		if (!updated) {
			return;
		}
		const isActive = this.deps.harnessMessageHandler.getActiveConversationId() === targetId;
		this.deps.postToWebview({
			type: 'conversationRenamed',
			conversationId: targetId,
			title: updated.title,
			titleSource: updated.titleSource,
			isActive,
		});
		if (emitFeedback) {
			const wasTruncated =
				Array.from(rawTitle.trim()).length > MAX_CONVERSATION_TITLE_LENGTH;
			this.deps.postToWebview({
				type: 'localCommandFeedback',
				conversationId: targetId,
				level: 'info',
				text: wasTruncated
					? `Renamed to "${updated.title}" (trimmed to ${MAX_CONVERSATION_TITLE_LENGTH} chars)`
					: `Renamed to "${updated.title}"`,
			});
		}
		await this.syncConversationList();
	}

	/** Pushes a full `conversationListSync` + `updateTopBarConversationMeta` snapshot to the webview. */
	public async syncConversationList(includeArchived = false): Promise<void> {
		await this.deps.conversationStore.initialize();
		const activeId =
			this.deps.harnessMessageHandler.getActiveConversationId() ??
			this.deps.conversationStore.getActiveThreadId();
		const metadataList = this.deps.conversationStore
			.listThreadMetadata({ includeArchived })
			.filter((meta) => !this.pendingDeletes.has(meta.id));

		const conversations = metadataList.map((meta) => this.toSummaryView(meta, activeId));
		const background = this.computeBackgroundSummary(conversations);

		this.deps.postToWebview({
			type: 'conversationListSync',
			conversations,
			activeConversationId: activeId,
			background,
		});
		this.postTopBarMeta(conversations, background, activeId);
	}

	/** Emits a lightweight `conversationStatusUpdate` and topBar badge refresh for a single thread. */
	public notifyConversationStatusChanged(conversationId: string): void {
		if (this.pendingDeletes.has(conversationId)) {
			return;
		}
		const meta = this.deps.conversationStore.getThreadMetadata(conversationId);
		if (!meta) {
			return;
		}
		const activeId =
			this.deps.harnessMessageHandler.getActiveConversationId() ??
			this.deps.conversationStore.getActiveThreadId();
		const allSummaries = this.deps.conversationStore
			.listThreadMetadata({ includeArchived: false })
			.filter((m) => !this.pendingDeletes.has(m.id))
			.map((m) => this.toSummaryView(m, activeId));
		const background = this.computeBackgroundSummary(allSummaries);
		const summary = this.toSummaryView(meta, activeId);

		this.deps.postToWebview({
			type: 'conversationStatusUpdate',
			conversation: summary,
			background,
		});
		this.postTopBarMeta(allSummaries, background, activeId);
	}

	/** Synchronously clears pending soft-delete timers and initiates permanent deletes (called on shutdown). */
	public commitPendingDeletesSync(): void {
		for (const [conversationId, pending] of [...this.pendingDeletes.entries()]) {
			clearTimeout(pending.timer);
			this.pendingDeletes.delete(conversationId);
			void this.commitPermanentDelete(conversationId).catch((error: unknown) => {
				logger.warn(LOG_SCOPES.SIDE_PANEL, 'Failed to commit pending delete on shutdown', () => ({
					conversationId,
					error: error instanceof Error ? error.message : String(error),
				}));
			});
		}
	}

	/** Disposes pending soft-delete timers. */
	public dispose(): void {
		this.commitPendingDeletesSync();
	}

	/** Increments and returns a monotonic switch generation aligned with `HarnessMessageHandler`. */
	private nextSwitchGeneration(): number {
		this.switchGeneration = Math.max(
			this.switchGeneration,
			this.deps.harnessMessageHandler.getSwitchGeneration()
		) + 1;
		return this.switchGeneration;
	}

	/** Permanently deletes a thread from `ConversationStore`, tears down its session/runtime, and evicts drafts. */
	private async commitPermanentDelete(conversationId: string): Promise<void> {
		this.deps.harnessMessageHandler.cancelPersistenceTimers(conversationId);
		await this.deps.harnessSessionManager.disposeConversationSession(conversationId, 'delete', {
			suppressEvents: true,
		});
		this.deps.runtimeRegistry.disposeRuntime(conversationId);
		await this.deps.conversationStore.deleteThread(conversationId);
		this.deps.postToWebview({
			type: 'evictConversationDraft',
			conversationId,
		});
	}

	/** Selects the next most-recently-updated non-deleted thread or creates a fresh draft after deleting active. */
	private async activateFallbackConversation(deletedId: string): Promise<void> {
		const candidates = this.deps.conversationStore
			.listThreadMetadata({ includeArchived: false })
			.filter((meta) => meta.id !== deletedId && !this.pendingDeletes.has(meta.id));

		if (candidates.length > 0) {
			const nextId = candidates[0].id;
			await this.deps.conversationStore.setActiveThread(nextId);
			const gen = this.nextSwitchGeneration();
			await this.deps.harnessMessageHandler.activateConversation(nextId, gen);
			return;
		}

		const fresh = await this.deps.conversationStore.createThread({
			harnessId: this.deps.harnessMessageHandler.getLastSelectedHarnessId(),
		});
		const runtime = this.deps.runtimeRegistry.getOrCreate(fresh.id);
		runtime.messagesHydrated = true;
		const gen = this.nextSwitchGeneration();
		await this.deps.harnessMessageHandler.activateConversation(fresh.id, gen);
	}

	/** Projects persisted thread metadata + live runtime status into a `ConversationSummaryView`. */
	private toSummaryView(
		meta: ConversationThreadMetadataV2,
		activeId: string | undefined
	): ConversationSummaryView {
		const runtime = this.deps.runtimeRegistry.get(meta.id);
		const activityStatus = this.deps.runtimeRegistry.getActivityStatus(meta.id);
		const harnessId = runtime?.selectedHarnessId ?? meta.harnessId;
		const harnessDisplayName = harnessId
			? (this.deps.harnessRegistry.getConfig(harnessId as HarnessId)?.displayName ?? harnessId)
			: undefined;
		const modelId = runtime?.selectedModelId ?? meta.lastModelId;

		return {
			id: meta.id,
			title: meta.title,
			titleSource: meta.titleSource,
			createdAt: meta.createdAt,
			updatedAt: meta.updatedAt,
			messageCount: meta.messageCount,
			lastMessagePreview: meta.lastMessagePreview,
			harnessId,
			harnessDisplayName,
			modelId,
			pinned: meta.pinned,
			archived: meta.archived,
			isActive: meta.id === activeId,
			activityStatus,
			pendingApprovalCount: runtime?.pendingApprovals.size ?? 0,
			pendingQuestionCount: runtime?.pendingQuestions.size ?? 0,
			unreadCompletion: runtime?.unreadCompletion ?? false,
		};
	}

	/** Computes aggregate background streaming, attention, and unread counters across non-active threads. */
	private computeBackgroundSummary(
		conversations: readonly ConversationSummaryView[]
	): BackgroundConversationSummary {
		let streamingCount = 0;
		let attentionCount = 0;
		let unreadCount = 0;
		const attentionThreads: BackgroundConversationSummary['attentionThreads'] = [];

		for (const conv of conversations) {
			if (conv.isActive) {
				continue;
			}
			if (conv.activityStatus === 'streaming' || conv.activityStatus === 'connecting') {
				streamingCount += 1;
			}
			if (conv.pendingApprovalCount > 0) {
				attentionCount += conv.pendingApprovalCount;
				attentionThreads.push({ id: conv.id, title: conv.title, kind: 'approval' });
			} else if (conv.pendingQuestionCount > 0) {
				attentionCount += conv.pendingQuestionCount;
				attentionThreads.push({ id: conv.id, title: conv.title, kind: 'question' });
			}
			if (conv.unreadCompletion) {
				unreadCount += 1;
			}
		}

		return {
			streamingCount,
			attentionCount,
			unreadCount,
			attentionThreads,
		};
	}

	/** Posts `updateTopBarConversationMeta` summarizing the active thread and background badges. */
	private postTopBarMeta(
		conversations?: readonly ConversationSummaryView[],
		background?: BackgroundConversationSummary,
		activeId?: string
	): void {
		const resolvedActiveId =
			activeId ??
			this.deps.harnessMessageHandler.getActiveConversationId() ??
			this.deps.conversationStore.getActiveThreadId();
		const list =
			conversations ??
			this.deps.conversationStore
				.listThreadMetadata({ includeArchived: false })
				.filter((m) => !this.pendingDeletes.has(m.id))
				.map((m) => this.toSummaryView(m, resolvedActiveId));
		const bg = background ?? this.computeBackgroundSummary(list);
		const activeConv = list.find((c) => c.id === resolvedActiveId);

		const meta: TopBarConversationMeta = {
			activeConversationId: resolvedActiveId,
			activeTitle: activeConv?.title ?? 'New chat',
			isActiveStreaming: activeConv?.activityStatus === 'streaming',
			backgroundStreamingCount: bg.streamingCount,
			backgroundAttentionCount: bg.attentionCount,
			backgroundUnreadCount: bg.unreadCount,
		};
		this.deps.postToWebview({
			type: 'updateTopBarConversationMeta',
			meta,
		});
	}
}
