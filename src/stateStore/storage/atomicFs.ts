import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import type { AtomicWriteOptions } from './storageTypes';

/** Transient Windows/OS error codes that warrant retrying an atomic temp-file rename. */
const RETRYABLE_RENAME_CODES = new Set(['EPERM', 'EBUSY', 'EACCES', 'EMFILE']);

/** Retry backoff schedule (ms) for normal atomic renames. */
const NORMAL_RENAME_BACKOFF_MS = [25, 60, 140, 300, 600] as const;

/** Truncated retry backoff schedule (ms) during `deactivate()` shutdown flush. */
const SHUTDOWN_RENAME_BACKOFF_MS = [25, 50] as const;

/** Default stale lockfile threshold (15 seconds) before a crashed holder's lock is reclaimed. */
const DEFAULT_LOCK_STALE_MS = 15_000;

/** Default maximum wait time (5 seconds) when acquiring a cross-process advisory lockfile. */
const DEFAULT_LOCK_TIMEOUT_MS = 5_000;

/** Default retry interval (25 ms) between advisory lockfile acquisition attempts. */
const DEFAULT_LOCK_RETRY_MS = 25;

/** Options for cross-process advisory lockfile acquisition. */
export interface AdvisoryLockOptions {
	staleMs?: number;
	timeoutMs?: number;
	retryDelayMs?: number;
}

/** Options for safe JSON file reads with optional corruption quarantine. */
export interface ReadJsonSafeOptions {
	quarantineOnCorrupt?: boolean;
	corruptDirPath?: string;
}

/** Extracts the POSIX/Node errno code from an unknown error value. */
function getErrnoCode(error: unknown): string | undefined {
	if (error && typeof error === 'object' && 'code' in error) {
		const code = (error as { code?: unknown }).code;
		return typeof code === 'string' ? code : undefined;
	}
	return undefined;
}

/** Sleeps asynchronously for `ms` milliseconds. */
function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Creates a directory recursively, applying POSIX `0o700` permissions on non-Windows platforms. */
export async function ensurePrivateDirectory(dirPath: string): Promise<void> {
	if (process.platform === 'win32') {
		await fs.mkdir(dirPath, { recursive: true });
	} else {
		await fs.mkdir(dirPath, { recursive: true, mode: 0o700 });
	}
}

/**
 * Atomically writes `data` to `targetFsPath` by writing a short sibling `.tmp` file and renaming
 * it into place with bounded Windows `EPERM`/`EBUSY`/`EACCES`/`EMFILE` retry backoff.
 * Never falls back to a blind truncating `fs.writeFile` on the target path.
 */
export async function writeFileAtomic(
	targetFsPath: string,
	data: Uint8Array | string,
	options: AtomicWriteOptions = {}
): Promise<void> {
	const dirPath = path.dirname(targetFsPath);
	await ensurePrivateDirectory(dirPath);

	const suffix = crypto.randomBytes(2).toString('hex');
	const tempFsPath = `${targetFsPath}.${suffix}.tmp`;
	const backoff = options.shutdownMode ? SHUTDOWN_RENAME_BACKOFF_MS : NORMAL_RENAME_BACKOFF_MS;

	try {
		if (process.platform === 'win32') {
			await fs.writeFile(tempFsPath, data);
		} else {
			await fs.writeFile(tempFsPath, data, { mode: 0o600 });
		}

		let lastError: unknown;
		for (let attempt = 0; attempt <= backoff.length; attempt++) {
			try {
				await fs.rename(tempFsPath, targetFsPath);
				return;
			} catch (error) {
				lastError = error;
				const code = getErrnoCode(error);
				if (!code || !RETRYABLE_RENAME_CODES.has(code) || attempt === backoff.length) {
					throw error;
				}
				const jitter = Math.floor(Math.random() * 10);
				await sleep(backoff[attempt] + jitter);
			}
		}
		throw lastError;
	} finally {
		await fs.unlink(tempFsPath).catch(() => undefined);
	}
}

/**
 * Acquires a cross-process advisory lockfile using exclusive `O_CREAT | O_EXCL` (`'wx'`),
 * runs `task`, and removes the lockfile on completion. Reclaims stale lockfiles older than
 * `staleMs` (default 15 s) to recover from crashed extension host processes.
 */
export async function withAdvisoryFileLock<T>(
	lockFilePath: string,
	task: () => Promise<T>,
	options: AdvisoryLockOptions = {}
): Promise<T> {
	const staleMs = options.staleMs ?? DEFAULT_LOCK_STALE_MS;
	const timeoutMs = options.timeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
	const retryDelayMs = options.retryDelayMs ?? DEFAULT_LOCK_RETRY_MS;
	const deadline = Date.now() + timeoutMs;

	await ensurePrivateDirectory(path.dirname(lockFilePath));

	let acquired = false;
	while (!acquired) {
		try {
			const handle = await fs.open(lockFilePath, 'wx', 0o600);
			try {
				await handle.writeFile(
					JSON.stringify({ pid: process.pid, acquiredAt: Date.now() }),
					'utf8'
				);
			} finally {
				await handle.close();
			}
			acquired = true;
		} catch (error) {
			if (getErrnoCode(error) !== 'EEXIST') {
				throw error;
			}
			// Check whether the existing lockfile is stale and safe to reclaim.
			try {
				const stat = await fs.stat(lockFilePath);
				if (Date.now() - stat.mtimeMs >= staleMs) {
					await fs.unlink(lockFilePath).catch(() => undefined);
					continue;
				}
			} catch {
				// Lockfile disappeared between EEXIST and stat; retry immediately.
				continue;
			}
			if (Date.now() >= deadline) {
				throw new Error(`Timed out waiting for advisory lockfile: ${lockFilePath}`);
			}
			await sleep(retryDelayMs);
		}
	}

	try {
		return await task();
	} finally {
		await fs.unlink(lockFilePath).catch(() => undefined);
	}
}

/**
 * Reads and parses a UTF-8 JSON file, returning `undefined` on `ENOENT`.
 * When `quarantineOnCorrupt` and `corruptDirPath` are provided, syntactically invalid JSON
 * files are moved into `corruptDirPath` using a short `MAX_PATH`-safe `<stem8>.<ts>.bak` name.
 */
export async function readJsonSafe<T>(
	filePath: string,
	options: ReadJsonSafeOptions = {}
): Promise<T | undefined> {
	let raw: string;
	try {
		raw = await fs.readFile(filePath, 'utf8');
	} catch (error) {
		if (getErrnoCode(error) === 'ENOENT') {
			return undefined;
		}
		throw error;
	}

	try {
		return JSON.parse(raw) as T;
	} catch (error) {
		if (options.quarantineOnCorrupt && options.corruptDirPath) {
			await quarantineCorruptFile(filePath, options.corruptDirPath);
			return undefined;
		}
		throw error;
	}
}

/** Moves a corrupt file into `corruptDirPath` with a short `<stem8>.<ts>.bak` filename. */
export async function quarantineCorruptFile(
	filePath: string,
	corruptDirPath: string
): Promise<string | undefined> {
	try {
		await ensurePrivateDirectory(corruptDirPath);
		const baseStem = path.basename(filePath, path.extname(filePath)).slice(0, 8) || 'corrupt';
		const backupName = `${baseStem}.${Date.now()}.bak`;
		const backupPath = path.join(corruptDirPath, backupName);
		await fs.rename(filePath, backupPath);
		return backupPath;
	} catch {
		return undefined;
	}
}

/** Deletes a file if it exists, ignoring `ENOENT`. */
export async function deleteFileIfExists(filePath: string): Promise<void> {
	try {
		await fs.unlink(filePath);
	} catch (error) {
		if (getErrnoCode(error) !== 'ENOENT') {
			throw error;
		}
	}
}

/** Recursively deletes a directory if it exists, ignoring `ENOENT`. */
export async function deleteDirectoryIfExists(dirPath: string): Promise<void> {
	await fs.rm(dirPath, { recursive: true, force: true });
}

/** Recursively sums byte sizes of all files under `dirPath`, returning `0` if the directory does not exist. */
export async function computeDirectorySizeBytes(dirPath: string): Promise<number> {
	let entries;
	try {
		entries = await fs.readdir(dirPath, { withFileTypes: true });
	} catch (error) {
		if (getErrnoCode(error) === 'ENOENT') {
			return 0;
		}
		throw error;
	}

	let total = 0;
	for (const entry of entries) {
		const fullPath = path.join(dirPath, entry.name);
		if (entry.isDirectory()) {
			total += await computeDirectorySizeBytes(fullPath);
		} else if (entry.isFile()) {
			try {
				const stat = await fs.stat(fullPath);
				total += stat.size;
			} catch {
				// Ignore files deleted concurrently during scan.
			}
		}
	}
	return total;
}
