import * as assert from 'assert';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import type * as vscode from 'vscode';
import { WORKSPACE_STORAGE } from '../constants';
import {
	ConversationStore,
	type ConversationMementoContext,
	type ConversationStorageBackend,
} from '../stateStore/conversationStore';
import {
	deleteDirectoryIfExists,
	deleteFileIfExists,
	readJsonSafe,
	withAdvisoryFileLock,
	writeFileAtomic,
} from '../stateStore/storage/atomicFs';
import { PathLockManager } from '../stateStore/storage/pathLockManager';
import type {
	AtomicWriteOptions,
	PersistedConversationIndexV2,
	ReadJsonOptions,
	WorkspaceStorageSnapshot,
} from '../stateStore/storage/storageTypes';

/** Minimal file-scheme Uri stand-in for pure-Node unit tests. */
function makeFileUri(fsPath: string): vscode.Uri {
	return {
		scheme: 'file',
		authority: '',
		path: fsPath.replace(/\\/g, '/'),
		query: '',
		fragment: '',
		fsPath,
		toString: () => `file://${fsPath.replace(/\\/g, '/')}`,
		with: () => makeFileUri(fsPath),
		toJSON: () => ({ scheme: 'file', fsPath }),
	} as unknown as vscode.Uri;
}

/** Pure-Node in-memory Memento double for `ExtensionContext.workspaceState`. */
function createMemoryContext(initial: Record<string, unknown> = {}): {
	context: ConversationMementoContext;
	state: Map<string, unknown>;
} {
	const state = new Map<string, unknown>(Object.entries(initial));
	const context: ConversationMementoContext = {
		workspaceState: {
			get<T>(key: string, defaultValue?: T): T | undefined {
				return state.has(key) ? (state.get(key) as T) : defaultValue;
			},
			async update(key: string, value: unknown): Promise<void> {
				if (value === undefined) {
					state.delete(key);
				} else {
					state.set(key, value);
				}
			},
		},
	};
	return { context, state };
}

/** Real-filesystem pure-Node backend implementing `ConversationStorageBackend`. */
function createDiskStorageBackend(rootDir: string): ConversationStorageBackend {
	const lockManager = new PathLockManager();
	const rootUri = makeFileUri(rootDir);
	const attachmentsUri = makeFileUri(path.join(rootDir, WORKSPACE_STORAGE.ATTACHMENTS_DIR));
	const snapshot: WorkspaceStorageSnapshot = {
		storageMode: 'workspace',
		storageRootUri: rootUri,
		attachmentsRootUri: attachmentsUri,
		workspaceName: 'test-ws',
		workspaceRoots: ['file:///test-ws'],
		workspaceRootsHash: '0123456789abcdef',
		workspaceFolderCount: 1,
		isTrusted: true,
	};

	return {
		async initialize(): Promise<WorkspaceStorageSnapshot> {
			await fs.mkdir(path.join(rootDir, WORKSPACE_STORAGE.CONVERSATIONS_DIR), {
				recursive: true,
			});
			return snapshot;
		},
		getSnapshot(): WorkspaceStorageSnapshot {
			return snapshot;
		},
		getConversationsIndexUri(): vscode.Uri {
			return makeFileUri(
				path.join(
					rootDir,
					WORKSPACE_STORAGE.CONVERSATIONS_DIR,
					WORKSPACE_STORAGE.CONVERSATIONS_INDEX_FILE
				)
			);
		},
		getTranscriptUri(conversationId: string): vscode.Uri {
			return makeFileUri(
				path.join(rootDir, WORKSPACE_STORAGE.CONVERSATIONS_DIR, `${conversationId}.json`)
			);
		},
		getConversationAttachmentsDirUri(conversationId: string): vscode.Uri {
			return makeFileUri(
				path.join(rootDir, WORKSPACE_STORAGE.ATTACHMENTS_DIR, conversationId)
			);
		},
		async readJson<T>(uri: vscode.Uri, options: ReadJsonOptions = {}): Promise<T | undefined> {
			return readJsonSafe<T>(uri.fsPath, {
				quarantineOnCorrupt: options.quarantineOnCorrupt,
				corruptDirPath: path.join(
					rootDir,
					WORKSPACE_STORAGE.CONVERSATIONS_DIR,
					WORKSPACE_STORAGE.CORRUPT_DIR
				),
			});
		},
		async writeJsonAtomic(
			uri: vscode.Uri,
			data: unknown,
			options: AtomicWriteOptions & { pretty?: boolean } = {}
		): Promise<void> {
			const serialized = options.pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
			await lockManager.runExclusive(uri.fsPath, async () => {
				await writeFileAtomic(uri.fsPath, serialized, { shutdownMode: options.shutdownMode });
			});
		},
		async withConversationsIndexLock<T>(task: () => Promise<T>): Promise<T> {
			const lockPath = path.join(
				rootDir,
				WORKSPACE_STORAGE.CONVERSATIONS_DIR,
				WORKSPACE_STORAGE.CONVERSATIONS_INDEX_LOCK_FILE
			);
			return lockManager.runExclusive(lockPath, () => withAdvisoryFileLock(lockPath, task));
		},
		async deleteFileIfExists(uri: vscode.Uri): Promise<void> {
			await lockManager.runExclusive(uri.fsPath, () => deleteFileIfExists(uri.fsPath));
		},
		async deleteDirectoryIfExists(uri: vscode.Uri): Promise<void> {
			await lockManager.runExclusive(uri.fsPath, () => deleteDirectoryIfExists(uri.fsPath));
		},
		async flush(): Promise<void> {
			await lockManager.waitForAll();
		},
	};
}

suite('ConversationStore v2', () => {
	let tempRoot: string;

	setup(async () => {
		tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'zolari-convstore-test-'));
	});

	teardown(async () => {
		await fs.rm(tempRoot, { recursive: true, force: true });
	});

	test('single-flight initialize() prevents concurrent cold-reload wipe race', async () => {
		const backend = createDiskStorageBackend(tempRoot);
		const { context } = createMemoryContext();
		const writer = new ConversationStore(context, backend);
		const created = await writer.createThread({ title: 'Persisted Thread' });
		await writer.upsertMessage(created.id, {
			id: 'msg-1',
			role: 'user',
			text: 'Keep me safe',
			timestamp: Date.now(),
			status: 'completed',
		});
		await writer.flush();

		// Simulate cold reload with concurrent initialize() + getOrCreateActiveThread() calls.
		const reader = new ConversationStore(context, backend);
		const [t1, t2] = await Promise.all([
			reader.getOrCreateActiveThread(),
			reader.getOrCreateActiveThread(),
		]);
		assert.strictEqual(t1.id, created.id);
		assert.strictEqual(t2.id, created.id);
		assert.strictEqual(t1.messages.length, 1);
		assert.strictEqual(t1.messages[0].text, 'Keep me safe');
		assert.strictEqual(reader.listThreads().length, 1);
	});

	test('migrates legacy v1 workspaceState index to disk v2 and clears legacy key', async () => {
		const backend = createDiskStorageBackend(tempRoot);
		const { context, state } = createMemoryContext({
			[WORKSPACE_STORAGE.STATE_KEYS.LEGACY_CONVERSATIONS_INDEX]: [
				{
					id: 'legacy-thread-1',
					title: 'Old Thread',
					createdAt: 1000,
					updatedAt: 2000,
					inlineMessages: [
						{ id: 'u1', role: 'user', text: 'From v1', timestamp: 1500, status: 'completed' },
					],
				},
			],
			[WORKSPACE_STORAGE.STATE_KEYS.ACTIVE_CONVERSATION_ID]: 'legacy-thread-1',
		});

		const store = new ConversationStore(context, backend);
		await store.initialize();
		await store.flush();

		assert.strictEqual(state.has(WORKSPACE_STORAGE.STATE_KEYS.LEGACY_CONVERSATIONS_INDEX), false);
		assert.strictEqual(state.get(WORKSPACE_STORAGE.STATE_KEYS.MIGRATION_VERSION), 2);

		const loaded = await store.loadThread('legacy-thread-1');
		assert.ok(loaded);
		assert.strictEqual(loaded.title, 'Old Thread');
		assert.strictEqual(loaded.messages.length, 1);
		assert.strictEqual(loaded.messages[0].text, 'From v1');
	});

	test('checkpointMessage writes <id>.json ONLY without incrementing index.json revision', async () => {
		const backend = createDiskStorageBackend(tempRoot);
		const { context } = createMemoryContext();
		const store = new ConversationStore(context, backend);
		const thread = await store.createThread();
		await store.flush();

		const indexUri = backend.getConversationsIndexUri()!;
		const beforeIndex = await backend.readJson<PersistedConversationIndexV2>(indexUri);
		assert.ok(beforeIndex);
		const revBefore = beforeIndex.revision;

		await store.checkpointMessage(thread.id, {
			id: 'stream-1',
			role: 'assistant',
			text: 'Streaming chunk 1...',
			timestamp: Date.now(),
			status: 'streaming',
		});
		await store.flush();

		const afterIndex = await backend.readJson<PersistedConversationIndexV2>(indexUri);
		assert.strictEqual(afterIndex?.revision, revBefore);

		// Reloading in a fresh store should recover the checkpointed streaming turn as 'interrupted'.
		const reloaded = new ConversationStore(context, backend);
		const recoveredThread = await reloaded.loadThread(thread.id);
		assert.ok(recoveredThread);
		assert.strictEqual(recoveredThread.messages.length, 1);
		assert.strictEqual(recoveredThread.messages[0].status, 'interrupted');
		assert.strictEqual(
			recoveredThread.messages[0].interruptedReason,
			'extension_host_restarted'
		);
	});

	test('excludes system dividers from messageCount, preview, and auto-title; delete tombstones block writes', async () => {
		const backend = createDiskStorageBackend(tempRoot);
		const { context } = createMemoryContext();
		const store = new ConversationStore(context, backend);
		const thread = await store.createThread();

		await store.upsertMessage(thread.id, {
			id: 'sys-1',
			role: 'system',
			text: 'Switched harness',
			timestamp: 1000,
			status: 'completed',
			systemEvent: { kind: 'harness_switch', toHarnessId: 'claude' },
		});
		assert.strictEqual(store.getThreadMetadata(thread.id)?.messageCount, 0);
		assert.strictEqual(store.getThreadMetadata(thread.id)?.title, 'New chat');
		assert.strictEqual(store.getThreadMetadata(thread.id)?.titleSource, 'default');

		await store.upsertMessage(thread.id, {
			id: 'u-1',
			role: 'user',
			text: 'Build a parser',
			timestamp: 2000,
			status: 'completed',
		});
		assert.strictEqual(store.getThreadMetadata(thread.id)?.messageCount, 1);
		assert.strictEqual(store.getThreadMetadata(thread.id)?.title, 'Build a parser');
		assert.strictEqual(store.getThreadMetadata(thread.id)?.titleSource, 'auto');
		assert.strictEqual(store.getThreadMetadata(thread.id)?.lastMessagePreview, 'Build a parser');

		const deleted = await store.deleteThread(thread.id);
		assert.strictEqual(deleted, true);
		await store.flush({ shutdownMode: true });

		// Post-delete upsert is ignored by tombstone.
		await store.upsertMessage(thread.id, {
			id: 'zombie',
			role: 'user',
			text: 'Should not resurrect',
			timestamp: 3000,
			status: 'completed',
		});
		assert.strictEqual(store.getThread(thread.id), undefined);
		store.dispose();
	});

	test('runOrphanGc preserves <24h orphans, active threads, and _staging while sweeping >24h orphans', async () => {
		const backend = createDiskStorageBackend(tempRoot);
		const { context } = createMemoryContext();
		const store = new ConversationStore(context, backend);
		const active = await store.createThread({ title: 'Keep Me' });
		await store.flush();

		const conversationsDir = path.join(tempRoot, WORKSPACE_STORAGE.CONVERSATIONS_DIR);
		const attachmentsDir = path.join(tempRoot, WORKSPACE_STORAGE.ATTACHMENTS_DIR);
		await fs.mkdir(path.join(attachmentsDir, WORKSPACE_STORAGE.STAGING_SUBDIR), {
			recursive: true,
		});

		const recentOrphanFile = path.join(conversationsDir, 'recent-orphan.json');
		const staleOrphanFile = path.join(conversationsDir, 'stale-orphan.json');
		const recentOrphanAttDir = path.join(attachmentsDir, 'recent-orphan');
		const staleOrphanAttDir = path.join(attachmentsDir, 'stale-orphan');
		const activeAttDir = path.join(attachmentsDir, active.id);

		await fs.writeFile(recentOrphanFile, '{}', 'utf8');
		await fs.writeFile(staleOrphanFile, '{}', 'utf8');
		await fs.mkdir(recentOrphanAttDir, { recursive: true });
		await fs.mkdir(staleOrphanAttDir, { recursive: true });
		await fs.mkdir(activeAttDir, { recursive: true });

		const nowMs = Date.now();
		const oldTime = new Date(nowMs - WORKSPACE_STORAGE.LIMITS.ORPHAN_GC_GRACE_MS - 60_000);
		await fs.utimes(staleOrphanFile, oldTime, oldTime);
		await fs.utimes(staleOrphanAttDir, oldTime, oldTime);
		await fs.utimes(activeAttDir, oldTime, oldTime);
		await fs.utimes(
			path.join(attachmentsDir, WORKSPACE_STORAGE.STAGING_SUBDIR),
			oldTime,
			oldTime
		);

		const result = await store.runOrphanGc({ nowMs });
		assert.strictEqual(result.removedTranscripts, 1);
		assert.strictEqual(result.removedAttachmentDirs, 1);

		// Stale orphans are removed.
		await assert.rejects(() => fs.stat(staleOrphanFile));
		await assert.rejects(() => fs.stat(staleOrphanAttDir));

		// Recent orphans, active thread attachments, and _staging are preserved.
		assert.ok(await fs.stat(recentOrphanFile));
		assert.ok(await fs.stat(recentOrphanAttDir));
		assert.ok(await fs.stat(activeAttDir));
		assert.ok(await fs.stat(path.join(attachmentsDir, WORKSPACE_STORAGE.STAGING_SUBDIR)));
		store.dispose();
	});

	test('reloadIndexFromDisk merges newer external revisions and ignores stale ones', async () => {
		const backend = createDiskStorageBackend(tempRoot);
		const { context } = createMemoryContext();
		const storeA = new ConversationStore(context, backend);
		const storeB = new ConversationStore(context, backend);

		const threadA = await storeA.createThread({ title: 'From Window A' });
		await storeA.flush();
		await storeB.initialize();

		let reloadedCount = 0;
		storeA.onDidChange((ev) => {
			if (ev.kind === 'reloaded') {
				reloadedCount += 1;
			}
		});

		// Same revision -> no-op.
		assert.strictEqual(await storeA.reloadIndexFromDisk(), false);

		// Sibling window B creates a new thread and flushes a higher revision.
		const threadB = await storeB.createThread({ title: 'From Window B' });
		await storeB.flush();

		assert.strictEqual(await storeA.reloadIndexFromDisk(), true);
		assert.strictEqual(reloadedCount, 1);
		assert.ok(storeA.getThreadMetadata(threadA.id));
		assert.strictEqual(storeA.getThreadMetadata(threadB.id)?.title, 'From Window B');

		storeA.dispose();
		storeB.dispose();
	});
});
