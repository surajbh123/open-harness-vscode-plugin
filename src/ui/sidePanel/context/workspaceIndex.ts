import * as path from 'path';
import * as vscode from 'vscode';
import { LOG_SCOPES } from '../../../constants';
import { getFileBaseName } from '../../../stateStore/context';
import { logger } from '../../../utils/logger/logger';

const MAX_INDEXED_FILES = 5000;
const DEFAULT_EXCLUDE_GLOB =
	'**/{node_modules,.git,dist,out,build,.next,.nuxt,coverage,.vscode-test}/**';

/** Indexed workspace file entry cached for fast `@` autocomplete queries. */
export interface IndexedFileEntry {
	path: string;
	relativePath: string;
	displayName: string;
	lowerRelativePath: string;
	lowerDisplayName: string;
}

/** Indexed workspace folder entry derived from workspace files with recursive file counts. */
export interface IndexedFolderEntry {
	path: string;
	relativePath: string;
	displayName: string;
	fileCount: number;
	depth: number;
	lowerRelativePath: string;
	lowerDisplayName: string;
}

/** Snapshot of indexed workspace files and folders. */
export interface WorkspaceIndexSnapshot {
	files: readonly IndexedFileEntry[];
	folders: readonly IndexedFolderEntry[];
	folderFileCounts: ReadonlyMap<string, number>;
}

/** Converts an absolute filesystem path to a workspace-relative POSIX path, prefixing folder name in multi-root workspaces. */
export function toWorkspaceRelativePath(fsPath: string): string {
	const folders = vscode.workspace.workspaceFolders;
	if (!folders || folders.length === 0) {
		return fsPath.replace(/\\/g, '/');
	}
	const uri = vscode.Uri.file(fsPath);
	const includeWorkspaceFolder = folders.length > 1;
	const relative = vscode.workspace.asRelativePath(uri, includeWorkspaceFolder);
	return relative.replace(/\\/g, '/');
}

/**
 * Maintains an in-memory cache of workspace files and unique folders with recursive
 * file counts, automatically invalidating when files are created or deleted or when
 * workspace folders change.
 */
export class WorkspaceIndex implements vscode.Disposable {
	private snapshot?: WorkspaceIndexSnapshot;
	private pendingBuild?: Promise<WorkspaceIndexSnapshot>;
	private readonly disposables: vscode.Disposable[] = [];

	/** Initializes file system and workspace folder watchers to invalidate cached entries lazily. */
	public constructor() {
		const watcher = vscode.workspace.createFileSystemWatcher('**/*');
		this.disposables.push(
			watcher,
			watcher.onDidCreate(() => this.invalidate()),
			watcher.onDidDelete(() => this.invalidate()),
			vscode.workspace.onDidChangeWorkspaceFolders(() => this.invalidate())
		);
	}

	/** Clears the cached workspace snapshot so the next query rebuilds it lazily. */
	public invalidate(): void {
		this.snapshot = undefined;
	}

	/** Returns the cached workspace file and folder snapshot, building it on demand if stale. */
	public async getSnapshot(): Promise<WorkspaceIndexSnapshot> {
		if (this.snapshot) {
			return this.snapshot;
		}
		if (!this.pendingBuild) {
			this.pendingBuild = this.buildSnapshot().finally(() => {
				this.pendingBuild = undefined;
			});
		}
		return this.pendingBuild;
	}

	/** Looks up the cached recursive file count for an absolute folder path. */
	public async getFolderFileCount(folderPath: string): Promise<number> {
		const snap = await this.getSnapshot();
		const normalized = path.resolve(folderPath).replace(/\\/g, '/').toLowerCase();
		return snap.folderFileCounts.get(normalized) ?? 0;
	}

	/** Disposes internal workspace watchers. */
	public dispose(): void {
		for (const disposable of this.disposables) {
			disposable.dispose();
		}
		this.disposables.length = 0;
	}

	/** Scans workspace files via `vscode.workspace.findFiles` and aggregates unique ancestor folders. */
	private async buildSnapshot(): Promise<WorkspaceIndexSnapshot> {
		const workspaceFolders = vscode.workspace.workspaceFolders;
		if (!workspaceFolders || workspaceFolders.length === 0) {
			const empty: WorkspaceIndexSnapshot = {
				files: [],
				folders: [],
				folderFileCounts: new Map(),
			};
			this.snapshot = empty;
			return empty;
		}

		try {
			const uris = await vscode.workspace.findFiles(
				'**/*',
				DEFAULT_EXCLUDE_GLOB,
				MAX_INDEXED_FILES
			);
			const files: IndexedFileEntry[] = [];
			const folderMap = new Map<string, IndexedFolderEntry>();
			const folderFileCounts = new Map<string, number>();

			for (const wsFolder of workspaceFolders) {
				const rootPath = path.resolve(wsFolder.uri.fsPath);
				const rootKey = rootPath.replace(/\\/g, '/').toLowerCase();
				const relPath =
					workspaceFolders.length > 1 ? wsFolder.name : wsFolder.name || getFileBaseName(rootPath);
				folderMap.set(rootKey, {
					path: rootPath,
					relativePath: relPath,
					displayName: wsFolder.name || getFileBaseName(rootPath),
					fileCount: 0,
					depth: 0,
					lowerRelativePath: relPath.toLowerCase(),
					lowerDisplayName: (wsFolder.name || getFileBaseName(rootPath)).toLowerCase(),
				});
				folderFileCounts.set(rootKey, 0);
			}

			for (const uri of uris) {
				const fsPath = path.resolve(uri.fsPath);
				const relativePath = toWorkspaceRelativePath(fsPath);
				const displayName = getFileBaseName(fsPath);
				files.push({
					path: fsPath,
					relativePath,
					displayName,
					lowerRelativePath: relativePath.toLowerCase(),
					lowerDisplayName: displayName.toLowerCase(),
				});

				const owningWorkspace = vscode.workspace.getWorkspaceFolder(uri);
				if (!owningWorkspace) {
					continue;
				}
				const wsRoot = path.resolve(owningWorkspace.uri.fsPath);
				let currentDir = path.dirname(fsPath);

				while (currentDir.length >= wsRoot.length) {
					const dirKey = currentDir.replace(/\\/g, '/').toLowerCase();
					const existing = folderMap.get(dirKey);
					if (existing) {
						existing.fileCount += 1;
						folderFileCounts.set(dirKey, existing.fileCount);
					} else {
						const folderRel = toWorkspaceRelativePath(currentDir);
						const folderName = getFileBaseName(currentDir);
						const depth = folderRel.split('/').filter(Boolean).length;
						folderMap.set(dirKey, {
							path: currentDir,
							relativePath: folderRel,
							displayName: folderName,
							fileCount: 1,
							depth,
							lowerRelativePath: folderRel.toLowerCase(),
							lowerDisplayName: folderName.toLowerCase(),
						});
						folderFileCounts.set(dirKey, 1);
					}

					if (currentDir === wsRoot) {
						break;
					}
					const parentDir = path.dirname(currentDir);
					if (parentDir === currentDir) {
						break;
					}
					currentDir = parentDir;
				}
			}

			files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
			const folders = Array.from(folderMap.values())
				.filter((folder) => folder.fileCount > 0)
				.sort((a, b) => a.depth - b.depth || a.relativePath.localeCompare(b.relativePath));

			const built: WorkspaceIndexSnapshot = { files, folders, folderFileCounts };
			this.snapshot = built;
			return built;
		} catch (error) {
			logger.error(LOG_SCOPES.WORKSPACE_CONTEXT, 'Failed to build workspace index', error);
			return { files: [], folders: [], folderFileCounts: new Map() };
		}
	}
}
