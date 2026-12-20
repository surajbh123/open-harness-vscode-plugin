import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import { COMPOSER_LIMITS, LOG_SCOPES, WORKSPACE_STORAGE } from '../../constants';
import type {
	ContextReference,
	ImageContextMimeType,
	ImageContextReference,
} from '../context/contextTypes';
import { logger } from '../../utils/logger/logger';
import {
	computeDirectorySizeBytes,
	deleteDirectoryIfExists,
	deleteFileIfExists,
	ensurePrivateDirectory,
	readJsonSafe,
	withAdvisoryFileLock,
	writeFileAtomic,
} from './atomicFs';
import { PathLockManager } from './pathLockManager';
import {
	assertUriInsideRoot,
	computeWorkspaceRootsHash,
	detectRasterImageMime,
	normalizeWorkspaceRootForHash,
	validateAttachmentFilename,
	validateConversationId,
} from './pathSecurity';
import type {
	AtomicWriteOptions,
	PersistedWorkspaceDescriptor,
	ReadJsonOptions,
	StagedImageAttachment,
	StagedTextAttachment,
	StorageMode,
	StorageUsageStats,
	TextAttachmentExt,
	WorkspaceStorageSnapshot,
} from './storageTypes';

/** Allowlist regex for persisted 16-hex ephemeral window identifiers. */
const EPHEMERAL_WINDOW_ID_PATTERN = /^[0-9a-f]{16}$/;

/** Maps a verified raster MIME type to its canonical lowercase file extension. */
function rasterMimeToExt(mimeType: ImageContextMimeType): string {
	switch (mimeType) {
		case 'image/jpeg':
			return 'jpg';
		case 'image/webp':
			return 'webp';
		case 'image/gif':
			return 'gif';
		case 'image/png':
		default:
			return 'png';
	}
}

/**
 * Authoritative workspace-scoped storage lifecycle manager for Zolari.
 * Synchronously resolves `storageMode`, `storageRootUri`, and `attachmentsRootUri`
 * in its constructor so webview `localResourceRoots` are available immediately without
 * awaiting disk I/O, then lazily initializes directories and `workspace.json` on startup.
 */
export class WorkspaceStorageService implements vscode.Disposable {
	private readonly context: vscode.ExtensionContext;
	private readonly lockManager = new PathLockManager();
	private readonly inFlightOps = new Set<Promise<unknown>>();
	private readonly changeEmitter = new vscode.EventEmitter<WorkspaceStorageSnapshot>();
	private readonly disposables: vscode.Disposable[] = [];

	private storageMode: StorageMode;
	private storageRootUri: vscode.Uri | undefined;
	private attachmentsRootUri: vscode.Uri | undefined;
	private ephemeralWindowId: string | undefined;
	private pendingEphemeralIdPersist = false;
	private workspaceName: string;
	private workspaceRoots: string[];
	private workspaceRootsHash: string;
	private isTrusted: boolean;
	private quotaWarning: { usedBytes: number; limitBytes: number } | undefined;
	private initPromise: Promise<WorkspaceStorageSnapshot> | undefined;
	private disposed = false;

	/** Fires whenever workspace folders, storage mode, trust, or quota warning state changes. */
	public readonly onDidChangeState: vscode.Event<WorkspaceStorageSnapshot> =
		this.changeEmitter.event;

	/**
	 * Synchronously resolves storage mode and root URIs from `ExtensionContext`.
	 * Uses `context.storageUri` for folder/multi-root/remote workspaces, isolates empty
	 * windows under `<globalStorageUri>/no-ws/<ephemeralWindowId>/`, and degrades to
	 * `'memory-only'` when neither URI is available.
	 */
	public constructor(context: vscode.ExtensionContext) {
		this.context = context;

		const rootInfo = this.readCurrentWorkspaceRoots();
		this.workspaceName = rootInfo.workspaceName;
		this.workspaceRoots = rootInfo.workspaceRoots;
		this.workspaceRootsHash = rootInfo.workspaceRootsHash;
		this.isTrusted = vscode.workspace.isTrusted;

		if (context.storageUri) {
			this.storageMode = 'workspace';
			this.storageRootUri = context.storageUri;
		} else if (context.globalStorageUri) {
			const storedId = context.workspaceState.get<string>(
				WORKSPACE_STORAGE.STATE_KEYS.EPHEMERAL_WINDOW_ID
			);
			if (storedId && EPHEMERAL_WINDOW_ID_PATTERN.test(storedId)) {
				this.ephemeralWindowId = storedId;
			} else {
				this.ephemeralWindowId = crypto.randomBytes(8).toString('hex');
				this.pendingEphemeralIdPersist = true;
			}
			this.storageMode = 'ephemeral-window';
			this.storageRootUri = vscode.Uri.joinPath(
				context.globalStorageUri,
				WORKSPACE_STORAGE.NO_WORKSPACE_ROOT_DIR,
				this.ephemeralWindowId
			);
		} else {
			this.storageMode = 'memory-only';
			this.storageRootUri = undefined;
		}

		this.attachmentsRootUri = this.storageRootUri
			? vscode.Uri.joinPath(this.storageRootUri, WORKSPACE_STORAGE.ATTACHMENTS_DIR)
			: undefined;

		this.disposables.push(
			vscode.workspace.onDidChangeWorkspaceFolders(() => {
				void this.handleWorkspaceFoldersChanged();
			}),
			vscode.workspace.onDidGrantWorkspaceTrust(() => {
				this.isTrusted = vscode.workspace.isTrusted;
				this.changeEmitter.fire(this.getSnapshot());
			})
		);
	}

	/**
	 * Single-flight async initialization that persists any newly minted ephemeral window ID,
	 * creates storage subdirectories, and writes `workspace.json`. Degrades cleanly to
	 * `'memory-only'` if the storage directory is unwritable.
	 */
	public initialize(): Promise<WorkspaceStorageSnapshot> {
		if (!this.initPromise) {
			this.initPromise = this.performInitialize();
		}
		return this.initPromise;
	}

	/** Returns the current storage mode, root URIs, workspace fingerprint, and trust state. */
	public getSnapshot(): WorkspaceStorageSnapshot {
		return {
			storageMode: this.storageMode,
			storageRootUri: this.storageRootUri,
			attachmentsRootUri: this.attachmentsRootUri,
			workspaceName: this.workspaceName,
			workspaceRoots: [...this.workspaceRoots],
			workspaceRootsHash: this.workspaceRootsHash,
			workspaceFolderCount: this.workspaceRoots.length,
			isTrusted: this.isTrusted,
			remoteName: vscode.env.remoteName,
			quotaWarning: this.quotaWarning ? { ...this.quotaWarning } : undefined,
		};
	}

	/** Returns the resolved workspace storage root URI, or `undefined` in `'memory-only'` mode. */
	public getStorageRootUri(): vscode.Uri | undefined {
		return this.storageRootUri;
	}

	/** Returns `<storageRoot>/conversations`, or `undefined` in `'memory-only'` mode. */
	public getConversationsDirUri(): vscode.Uri | undefined {
		if (!this.storageRootUri) {
			return undefined;
		}
		const target = vscode.Uri.joinPath(
			this.storageRootUri,
			WORKSPACE_STORAGE.CONVERSATIONS_DIR
		);
		assertUriInsideRoot(this.storageRootUri, target);
		return target;
	}

	/** Returns `<storageRoot>/conversations/index.json`, or `undefined` in `'memory-only'` mode. */
	public getConversationsIndexUri(): vscode.Uri | undefined {
		const dir = this.getConversationsDirUri();
		if (!dir || !this.storageRootUri) {
			return undefined;
		}
		const target = vscode.Uri.joinPath(dir, WORKSPACE_STORAGE.CONVERSATIONS_INDEX_FILE);
		assertUriInsideRoot(this.storageRootUri, target);
		return target;
	}

	/** Returns `<storageRoot>/conversations/.index.lock`, or `undefined` in `'memory-only'` mode. */
	public getConversationsIndexLockUri(): vscode.Uri | undefined {
		const dir = this.getConversationsDirUri();
		if (!dir || !this.storageRootUri) {
			return undefined;
		}
		const target = vscode.Uri.joinPath(dir, WORKSPACE_STORAGE.CONVERSATIONS_INDEX_LOCK_FILE);
		assertUriInsideRoot(this.storageRootUri, target);
		return target;
	}

	/** Returns `<storageRoot>/conversations/.corrupt`, or `undefined` in `'memory-only'` mode. */
	public getCorruptDirUri(): vscode.Uri | undefined {
		const dir = this.getConversationsDirUri();
		if (!dir || !this.storageRootUri) {
			return undefined;
		}
		const target = vscode.Uri.joinPath(dir, WORKSPACE_STORAGE.CORRUPT_DIR);
		assertUriInsideRoot(this.storageRootUri, target);
		return target;
	}

	/** Returns `<storageRoot>/conversations/<conversationId>.json` after strict ID and containment validation. */
	public getTranscriptUri(conversationId: string): vscode.Uri | undefined {
		const validId = validateConversationId(conversationId);
		const dir = this.getConversationsDirUri();
		if (!dir || !this.storageRootUri) {
			return undefined;
		}
		const target = vscode.Uri.joinPath(dir, `${validId}.json`);
		assertUriInsideRoot(this.storageRootUri, target);
		return target;
	}

	/** Returns `<storageRoot>/attachments` (the sole writable directory exposed to webview `localResourceRoots`). */
	public getAttachmentsRootUri(): vscode.Uri | undefined {
		return this.attachmentsRootUri;
	}

	/** Returns `<storageRoot>/attachments/_staging`, or `undefined` in `'memory-only'` mode. */
	public getStagingAttachmentsDirUri(): vscode.Uri | undefined {
		if (!this.attachmentsRootUri) {
			return undefined;
		}
		const target = vscode.Uri.joinPath(
			this.attachmentsRootUri,
			WORKSPACE_STORAGE.STAGING_SUBDIR
		);
		assertUriInsideRoot(this.attachmentsRootUri, target);
		return target;
	}

	/** Returns `<storageRoot>/attachments/<conversationId>` after strict ID and containment validation. */
	public getConversationAttachmentsDirUri(conversationId: string): vscode.Uri | undefined {
		const validId = validateConversationId(conversationId);
		if (!this.attachmentsRootUri) {
			return undefined;
		}
		const target = vscode.Uri.joinPath(this.attachmentsRootUri, validId);
		assertUriInsideRoot(this.attachmentsRootUri, target);
		return target;
	}

	/** Returns `<storageRoot>/handoffs`, or `undefined` in `'memory-only'` mode. */
	public getHandoffsDirUri(): vscode.Uri | undefined {
		if (!this.storageRootUri) {
			return undefined;
		}
		const target = vscode.Uri.joinPath(this.storageRootUri, WORKSPACE_STORAGE.HANDOFFS_DIR);
		assertUriInsideRoot(this.storageRootUri, target);
		return target;
	}

	/**
	 * Reads and parses a JSON file inside `storageRootUri`, returning `undefined` on missing
	 * files or quarantined corruption.
	 */
	public async readJson<T>(
		uri: vscode.Uri,
		options: ReadJsonOptions = {}
	): Promise<T | undefined> {
		if (!this.storageRootUri) {
			return undefined;
		}
		assertUriInsideRoot(this.storageRootUri, uri);

		if (uri.scheme === 'file') {
			const corruptDir = this.getCorruptDirUri();
			return readJsonSafe<T>(uri.fsPath, {
				quarantineOnCorrupt: options.quarantineOnCorrupt,
				corruptDirPath: corruptDir?.fsPath,
			});
		}

		try {
			const bytes = await vscode.workspace.fs.readFile(uri);
			return JSON.parse(Buffer.from(bytes).toString('utf8')) as T;
		} catch (error) {
			if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') {
				return undefined;
			}
			if (error instanceof SyntaxError && options.quarantineOnCorrupt) {
				return undefined;
			}
			throw error;
		}
	}

	/**
	 * Serializes and atomically writes JSON to `uri` inside `storageRootUri`, using a per-path
	 * FIFO mutex and tracking the operation for `flush()`.
	 */
	public writeJsonAtomic(
		uri: vscode.Uri,
		data: unknown,
		options: AtomicWriteOptions & { pretty?: boolean } = {}
	): Promise<void> {
		if (!this.storageRootUri) {
			return Promise.resolve();
		}
		assertUriInsideRoot(this.storageRootUri, uri);
		const serialized = options.pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);

		return this.trackOperation(
			this.lockManager.runExclusive(uri.toString(), async () => {
				if (uri.scheme === 'file') {
					await writeFileAtomic(uri.fsPath, serialized, {
						shutdownMode: options.shutdownMode,
					});
					return;
				}
				const parentUri = vscode.Uri.joinPath(uri, '..');
				await vscode.workspace.fs.createDirectory(parentUri);
				await vscode.workspace.fs.writeFile(uri, Buffer.from(serialized, 'utf8'));
			})
		);
	}

	/**
	 * Executes `task` while holding the cross-process advisory lockfile (`conversations/.index.lock`)
	 * and per-path mutex keyed on `.index.lock` (distinct from `index.json` so `writeJsonAtomic`
	 * inside `task` does not self-deadlock on `PathLockManager`).
	 */
	public async withConversationsIndexLock<T>(task: () => Promise<T>): Promise<T> {
		const indexUri = this.getConversationsIndexUri();
		const lockUri = this.getConversationsIndexLockUri();
		if (!indexUri || !lockUri) {
			return task();
		}
		return this.trackOperation(
			this.lockManager.runExclusive(lockUri.toString(), async () => {
				if (lockUri.scheme === 'file') {
					return withAdvisoryFileLock(lockUri.fsPath, task, {
						staleMs: WORKSPACE_STORAGE.LIMITS.INDEX_LOCK_STALE_MS,
					});
				}
				return task();
			})
		);
	}

	/** Deletes a file inside `storageRootUri` if it exists, serialized by per-path mutex. */
	public deleteFileIfExists(uri: vscode.Uri): Promise<void> {
		if (!this.storageRootUri) {
			return Promise.resolve();
		}
		assertUriInsideRoot(this.storageRootUri, uri);
		return this.trackOperation(
			this.lockManager.runExclusive(uri.toString(), async () => {
				if (uri.scheme === 'file') {
					await deleteFileIfExists(uri.fsPath);
					return;
				}
				try {
					await vscode.workspace.fs.delete(uri, { useTrash: false });
				} catch (error) {
					if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') {
						return;
					}
					throw error;
				}
			})
		);
	}

	/** Recursively deletes a directory inside `storageRootUri` if it exists. */
	public deleteDirectoryIfExists(uri: vscode.Uri): Promise<void> {
		if (!this.storageRootUri) {
			return Promise.resolve();
		}
		assertUriInsideRoot(this.storageRootUri, uri);
		return this.trackOperation(
			this.lockManager.runExclusive(uri.toString(), async () => {
				if (uri.scheme === 'file') {
					await deleteDirectoryIfExists(uri.fsPath);
					return;
				}
				try {
					await vscode.workspace.fs.delete(uri, { recursive: true, useTrash: false });
				} catch (error) {
					if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') {
						return;
					}
					throw error;
				}
			})
		);
	}

	/**
	 * Validates raster image magic bytes and size cap (15 MiB), then stages the binary image
	 * into `<storageRoot>/attachments/_staging/<sha256-16>.<ext>`.
	 */
	public async stageImageAttachment(
		buffer: Buffer,
		declaredMimeType?: ImageContextMimeType
	): Promise<StagedImageAttachment> {
		if (!this.attachmentsRootUri) {
			throw new Error('Disk attachment staging is unavailable in memory-only storage mode.');
		}
		if (buffer.length === 0) {
			throw new Error('Image attachment is empty.');
		}
		if (buffer.length > WORKSPACE_STORAGE.LIMITS.MAX_ATTACHMENT_BYTES) {
			throw new Error(
				`Image attachment exceeds the ${Math.round(WORKSPACE_STORAGE.LIMITS.MAX_ATTACHMENT_BYTES / (1024 * 1024))} MiB size limit.`
			);
		}

		const verifiedMime = detectRasterImageMime(buffer);
		if (!verifiedMime) {
			throw new Error(
				`Unsupported or invalid image payload (expected PNG, JPEG, WebP, or GIF; received ${declaredMimeType ?? 'unknown'}).`
			);
		}

		const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
		const ext = rasterMimeToExt(verifiedMime);
		const fileName = validateAttachmentFilename(`${sha256.slice(0, 16)}.${ext}`);
		const stagingDir = this.getStagingAttachmentsDirUri();
		if (!stagingDir) {
			throw new Error('Staging directory is unavailable.');
		}
		const targetUri = vscode.Uri.joinPath(stagingDir, fileName);
		assertUriInsideRoot(this.attachmentsRootUri, targetUri);

		await this.trackOperation(
			this.lockManager.runExclusive(targetUri.toString(), async () => {
				if (targetUri.scheme === 'file') {
					await writeFileAtomic(targetUri.fsPath, buffer);
					return;
				}
				await vscode.workspace.fs.createDirectory(stagingDir);
				await vscode.workspace.fs.writeFile(targetUri, buffer);
			})
		);

		const attachmentRelPath = `${WORKSPACE_STORAGE.STAGING_SUBDIR}/${fileName}`;
		return {
			sha256,
			fileUri: targetUri,
			attachmentRelPath,
			byteLength: buffer.length,
			mimeType: verifiedMime,
		};
	}

	/**
	 * Validates UTF-8 size cap (5 MiB) and stages a large pasted text payload into
	 * `<storageRoot>/attachments/_staging/paste-<8hex>.<ext>` using a random filename.
	 */
	public async stageTextAttachment(
		content: string,
		ext: TextAttachmentExt = 'txt'
	): Promise<StagedTextAttachment> {
		if (!this.attachmentsRootUri) {
			throw new Error('Disk attachment staging is unavailable in memory-only storage mode.');
		}
		const buffer = Buffer.from(content, 'utf8');
		if (buffer.length === 0) {
			throw new Error('Pasted text attachment is empty.');
		}
		if (buffer.length > COMPOSER_LIMITS.MAX_PASTED_TEXT_BYTES) {
			throw new Error(
				`Pasted text exceeds the ${Math.round(COMPOSER_LIMITS.MAX_PASTED_TEXT_BYTES / (1024 * 1024))} MiB size limit.`
			);
		}

		const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
		const randomId = crypto.randomBytes(4).toString('hex');
		const fileName = validateAttachmentFilename(`paste-${randomId}.${ext}`);
		const stagingDir = this.getStagingAttachmentsDirUri();
		if (!stagingDir) {
			throw new Error('Staging directory is unavailable.');
		}
		const targetUri = vscode.Uri.joinPath(stagingDir, fileName);
		assertUriInsideRoot(this.attachmentsRootUri, targetUri);

		await this.trackOperation(
			this.lockManager.runExclusive(targetUri.toString(), async () => {
				if (targetUri.scheme === 'file') {
					await writeFileAtomic(targetUri.fsPath, buffer);
					return;
				}
				await vscode.workspace.fs.createDirectory(stagingDir);
				await vscode.workspace.fs.writeFile(targetUri, buffer);
			})
		);

		let newlines = 0;
		for (let i = 0; i < content.length; i += 1) {
			if (content.charCodeAt(i) === 10) {
				newlines += 1;
			}
		}
		const lineCount = content.endsWith('\n') ? newlines : newlines + 1;
		const attachmentRelPath = `${WORKSPACE_STORAGE.STAGING_SUBDIR}/${fileName}`;
		return {
			fileName,
			sha256,
			fileUri: targetUri,
			attachmentRelPath,
			byteLength: buffer.length,
			lineCount,
			ext,
		};
	}

	/**
	 * Promotes any staged image or pasted-text file attachments in `refs` from
	 * `attachments/_staging/` into `attachments/<conversationId>/` so deleting a
	 * conversation removes its attachments cleanly.
	 */
	public async promoteStagedAttachments(
		conversationId: string,
		refs: readonly ContextReference[]
	): Promise<ContextReference[]> {
		const validId = validateConversationId(conversationId);
		const attachmentsRoot = this.attachmentsRootUri;
		const destDir = this.getConversationAttachmentsDirUri(validId);
		if (!attachmentsRoot || !destDir) {
			return [...refs];
		}

		const promoted: ContextReference[] = [];
		for (const ref of refs) {
			if (ref.kind !== 'image' && ref.kind !== 'file') {
				promoted.push(ref);
				continue;
			}
			const relPath = ref.attachmentRelPath;
			if (!relPath) {
				promoted.push(ref);
				continue;
			}
			const stagingPrefix = `${WORKSPACE_STORAGE.STAGING_SUBDIR}/`;
			if (!relPath.startsWith(stagingPrefix)) {
				promoted.push(ref);
				continue;
			}

			const fileName = relPath.slice(stagingPrefix.length);
			try {
				validateAttachmentFilename(fileName);
				const srcUri = vscode.Uri.joinPath(
					attachmentsRoot,
					WORKSPACE_STORAGE.STAGING_SUBDIR,
					fileName
				);
				const destUri = vscode.Uri.joinPath(destDir, fileName);
				assertUriInsideRoot(attachmentsRoot, srcUri);
				assertUriInsideRoot(attachmentsRoot, destUri);

				if (srcUri.scheme === 'file' && destUri.scheme === 'file') {
					await ensurePrivateDirectory(destDir.fsPath);
					const bytes = await fs.readFile(srcUri.fsPath);
					await writeFileAtomic(destUri.fsPath, bytes);
				} else {
					await vscode.workspace.fs.createDirectory(destDir);
					await vscode.workspace.fs.copy(srcUri, destUri, { overwrite: true });
				}

				promoted.push({
					...ref,
					path: destUri.fsPath,
					attachmentRelPath: `${validId}/${fileName}`,
				});
			} catch (error) {
				logger.warn(
					LOG_SCOPES.WORKSPACE_STORAGE,
					'Failed to promote staged attachment',
					() => ({
						conversationId: validId,
						attachmentRelPath: relPath,
						error,
					})
				);
				promoted.push(ref);
			}
		}
		return promoted;
	}

	/**
	 * Resolves a webview-safe URI for an `ImageContextReference` strictly contained inside
	 * `attachmentsRootUri`. Never reads or exposes arbitrary `ref.path` locations outside `attachments/`.
	 */
	public resolveAttachmentWebviewUri(
		webview: vscode.Webview,
		ref: ImageContextReference
	): string | undefined {
		const attachmentsRoot = this.attachmentsRootUri;
		if (!attachmentsRoot || !ref.attachmentRelPath) {
			return undefined;
		}
		const normalizedRel = ref.attachmentRelPath.replace(/\\/g, '/').replace(/^\/+/, '');
		const segments = normalizedRel.split('/').filter((segment) => segment.length > 0);
		if (segments.length !== 2) {
			return undefined;
		}
		const [folderSegment, fileName] = segments;
		if (folderSegment !== WORKSPACE_STORAGE.STAGING_SUBDIR) {
			try {
				validateConversationId(folderSegment);
			} catch {
				return undefined;
			}
		}
		try {
			validateAttachmentFilename(fileName);
			const resolvedUri = vscode.Uri.joinPath(attachmentsRoot, folderSegment, fileName);
			assertUriInsideRoot(attachmentsRoot, resolvedUri);
			return webview.asWebviewUri(resolvedUri).toString();
		} catch {
			return undefined;
		}
	}

	/** Computes approximate disk usage of `conversations/` and `attachments/` against the soft quota. */
	public async computeStorageUsage(): Promise<StorageUsageStats> {
		const limitBytes =
			this.storageMode === 'ephemeral-window'
				? WORKSPACE_STORAGE.LIMITS.MAX_EPHEMERAL_STORAGE_BYTES
				: WORKSPACE_STORAGE.LIMITS.MAX_WORKSPACE_STORAGE_BYTES;

		const conversationsDir = this.getConversationsDirUri();
		const attachmentsDir = this.getAttachmentsRootUri();
		if (!conversationsDir || !attachmentsDir || conversationsDir.scheme !== 'file') {
			return {
				conversationsBytes: 0,
				attachmentsBytes: 0,
				totalBytes: 0,
				limitBytes,
				overSoftQuota: false,
			};
		}

		const [conversationsBytes, attachmentsBytes] = await Promise.all([
			computeDirectorySizeBytes(conversationsDir.fsPath),
			computeDirectorySizeBytes(attachmentsDir.fsPath),
		]);
		const totalBytes = conversationsBytes + attachmentsBytes;
		const overSoftQuota = totalBytes > limitBytes;
		this.quotaWarning = overSoftQuota ? { usedBytes: totalBytes, limitBytes } : undefined;
		return {
			conversationsBytes,
			attachmentsBytes,
			totalBytes,
			limitBytes,
			overSoftQuota,
		};
	}

	/** Waits for all tracked in-flight storage writes and locks to finish cleanly. */
	public async flush(_options: AtomicWriteOptions = {}): Promise<void> {
		await Promise.allSettled(Array.from(this.inFlightOps));
		await this.lockManager.waitForAll();
	}

	/** Disposes workspace event listeners and the state change emitter. */
	public dispose(): void {
		if (this.disposed) {
			return;
		}
		this.disposed = true;
		for (const disposable of this.disposables) {
			disposable.dispose();
		}
		this.disposables.length = 0;
		this.changeEmitter.dispose();
	}

	/** Executes one-time startup directory creation and `workspace.json` persistence. */
	private async performInitialize(): Promise<WorkspaceStorageSnapshot> {
		if (this.pendingEphemeralIdPersist && this.ephemeralWindowId) {
			this.pendingEphemeralIdPersist = false;
			try {
				await this.context.workspaceState.update(
					WORKSPACE_STORAGE.STATE_KEYS.EPHEMERAL_WINDOW_ID,
					this.ephemeralWindowId
				);
			} catch (error) {
				logger.warn(
					LOG_SCOPES.WORKSPACE_STORAGE,
					'Failed to persist ephemeralWindowId to workspaceState',
					error
				);
			}
		}

		if (!this.storageRootUri || this.storageMode === 'memory-only') {
			return this.getSnapshot();
		}

		try {
			const conversationsDir = this.getConversationsDirUri();
			const stagingDir = this.getStagingAttachmentsDirUri();
			if (this.storageRootUri.scheme === 'file') {
				await ensurePrivateDirectory(this.storageRootUri.fsPath);
				if (conversationsDir) {
					await ensurePrivateDirectory(conversationsDir.fsPath);
				}
				if (stagingDir) {
					await ensurePrivateDirectory(stagingDir.fsPath);
				}
			} else {
				await vscode.workspace.fs.createDirectory(this.storageRootUri);
				if (conversationsDir) {
					await vscode.workspace.fs.createDirectory(conversationsDir);
				}
				if (stagingDir) {
					await vscode.workspace.fs.createDirectory(stagingDir);
				}
			}

			await this.writeWorkspaceDescriptor();
			logger.info(LOG_SCOPES.WORKSPACE_STORAGE, 'Initialized WorkspaceStorageService', () => ({
				storageMode: this.storageMode,
				workspaceRootsHash: this.workspaceRootsHash,
				workspaceFolderCount: this.workspaceRoots.length,
			}));
		} catch (error) {
			logger.warn(
				LOG_SCOPES.WORKSPACE_STORAGE,
				'Storage root is unwritable; degrading to memory-only mode',
				error
			);
			this.storageMode = 'memory-only';
			this.storageRootUri = undefined;
			this.attachmentsRootUri = undefined;
			this.changeEmitter.fire(this.getSnapshot());
		}

		return this.getSnapshot();
	}

	/** Reads and updates `<storageRoot>/workspace.json` with current workspace roots and activity timestamp. */
	private async writeWorkspaceDescriptor(): Promise<void> {
		if (!this.storageRootUri || this.storageMode === 'memory-only') {
			return;
		}
		const metaUri = vscode.Uri.joinPath(
			this.storageRootUri,
			WORKSPACE_STORAGE.WORKSPACE_META_FILE
		);
		const existing = await this.readJson<PersistedWorkspaceDescriptor>(metaUri).catch(
			() => undefined
		);
		const now = Date.now();
		const descriptor: PersistedWorkspaceDescriptor = {
			schemaVersion: WORKSPACE_STORAGE.WORKSPACE_META_SCHEMA_VERSION,
			storageMode: this.storageMode,
			workspaceName: this.workspaceName,
			workspaceRoots: [...this.workspaceRoots],
			workspaceRootsHash: this.workspaceRootsHash,
			remoteName: vscode.env.remoteName,
			createdAt: existing?.createdAt ?? now,
			lastActiveAt: now,
			estimatedStorageBytes: existing?.estimatedStorageBytes,
		};
		await this.writeJsonAtomic(metaUri, descriptor, { pretty: true });
	}

	/** Recomputes workspace root fingerprint and updates `workspace.json` when multi-root folders change. */
	private async handleWorkspaceFoldersChanged(): Promise<void> {
		const rootInfo = this.readCurrentWorkspaceRoots();
		this.workspaceName = rootInfo.workspaceName;
		this.workspaceRoots = rootInfo.workspaceRoots;
		this.workspaceRootsHash = rootInfo.workspaceRootsHash;
		this.changeEmitter.fire(this.getSnapshot());
		try {
			await this.writeWorkspaceDescriptor();
		} catch (error) {
			logger.warn(
				LOG_SCOPES.WORKSPACE_STORAGE,
				'Failed to update workspace.json after workspace folder change',
				error
			);
		}
	}

	/** Extracts canonical sorted workspace roots, hash, and display label from `vscode.workspace`. */
	private readCurrentWorkspaceRoots(): {
		workspaceName: string;
		workspaceRoots: string[];
		workspaceRootsHash: string;
	} {
		const folders = vscode.workspace.workspaceFolders ?? [];
		const workspaceRoots = folders
			.map((folder) => normalizeWorkspaceRootForHash(folder.uri))
			.sort();
		const workspaceRootsHash = computeWorkspaceRootsHash(workspaceRoots);
		const workspaceName =
			vscode.workspace.name ??
			folders[0]?.name ??
			(vscode.workspace.workspaceFile
				? path.basename(vscode.workspace.workspaceFile.fsPath)
				: 'Empty Window');
		return { workspaceName, workspaceRoots, workspaceRootsHash };
	}

	/** Registers an async storage operation in `inFlightOps` until it settles. */
	private trackOperation<T>(promise: Promise<T>): Promise<T> {
		this.inFlightOps.add(promise);
		void promise.finally(() => {
			this.inFlightOps.delete(promise);
		});
		return promise;
	}
}
