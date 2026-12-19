import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { APP_NAME, LOG_SCOPES, LOGGING_CONFIG } from '../../constants';

declare global {
	/** Compile-time flag injected by esbuild (`true` in dev builds, `false` in `--production` builds). */
	const __DEV__: boolean | undefined;
}

type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

/** Eager string or lazy thunk evaluated only when structured logging is active. */
export type LogMessage = string | (() => string);

/** Eager payload or lazy thunk evaluated only when structured logging is active. */
export type LogData = unknown | (() => unknown);

let outputChannel: vscode.OutputChannel | undefined;
let logFilePath: string | undefined;
let logDirectoryPath: string | undefined;
let currentLogFileSizeBytes = 0;
let contextSubscriptions: vscode.Disposable[] | undefined;
let sinksInitialized = false;
let runtimeLoggingEnabled = false;

let pendingChunks: string[] = [];
let pendingBytes = 0;
let flushTimer: NodeJS.Timeout | undefined;
let writeChain: Promise<void> = Promise.resolve();
const createdSessionPaths = new Set<string>();

/** Returns `true` only in compile-time development builds (`__DEV__ === true`). */
function isDevBuild(): boolean {
	return typeof __DEV__ !== 'undefined' && __DEV__;
}

/** Reads the user-configured `zolari.logging.enabled` setting (defaults to `false`). */
function readProductionLoggingSetting(): boolean {
	return vscode.workspace
		.getConfiguration(LOGGING_CONFIG.SETTINGS_SECTION)
		.get<boolean>(LOGGING_CONFIG.ENABLED_SETTING_KEY, false);
}

/**
 * Reports whether structured Zolari logging is currently active.
 * Always `true` in development builds (`__DEV__ === true`); in production builds,
 * defaults to `false` and reflects the live `zolari.logging.enabled` VS Code setting.
 */
function isLoggingEnabled(): boolean {
	return isDevBuild() || runtimeLoggingEnabled;
}

/** Formats local time as a filesystem-safe, sortable `YYYYMMDD-HHmmss` stamp for log filenames. */
function formatFileTimestamp(date: Date = new Date()): string {
	const year = String(date.getFullYear());
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	const hours = String(date.getHours()).padStart(2, '0');
	const minutes = String(date.getMinutes()).padStart(2, '0');
	const seconds = String(date.getSeconds()).padStart(2, '0');
	return `${year}${month}${day}-${hours}${minutes}${seconds}`;
}

/**
 * Resolves the workspace-scoped log directory (`<context.storageUri>/logs/`),
 * falling back to `<context.logUri>/logs/` when no workspace folder is open.
 */
function resolveLogDirectoryPath(context: vscode.ExtensionContext): string {
	const baseDir = context.storageUri?.fsPath ?? context.logUri.fsPath;
	return path.join(baseDir, LOGGING_CONFIG.LOGS_DIR_NAME);
}

/** Checks whether a filename belongs to Zolari's managed session log files. */
function isManagedLogFileName(fileName: string): boolean {
	if (!fileName.endsWith(LOGGING_CONFIG.FILE_EXTENSION)) {
		return false;
	}
	return (
		fileName.startsWith(`${LOGGING_CONFIG.DEV_FILE_PREFIX}-`) ||
		fileName.startsWith(`${LOGGING_CONFIG.PROD_FILE_PREFIX}-`)
	);
}

/**
 * Builds a unique timestamped log file path inside `dirPath` (e.g.
 * `zolari-dev-20261219-084748.log` or `zolari-20261219-084748.log`), appending a
 * numeric suffix if a file with the same second-precision timestamp already exists
 * on disk or was already allocated during this session.
 */
function createUniqueLogFilePath(dirPath: string): string {
	const prefix = isDevBuild() ? LOGGING_CONFIG.DEV_FILE_PREFIX : LOGGING_CONFIG.PROD_FILE_PREFIX;
	const stamp = formatFileTimestamp();
	const ext = LOGGING_CONFIG.FILE_EXTENSION;

	let candidate = path.join(dirPath, `${prefix}-${stamp}${ext}`);
	let suffix = 2;
	while (
		candidate === logFilePath ||
		createdSessionPaths.has(candidate) ||
		fs.existsSync(candidate)
	) {
		candidate = path.join(dirPath, `${prefix}-${stamp}-${suffix}${ext}`);
		suffix += 1;
	}
	createdSessionPaths.add(candidate);
	return candidate;
}

/**
 * Prunes the oldest managed Zolari log files in `dirPath` asynchronously so at most
 * {@link LOGGING_CONFIG.MAX_RETAINED_FILES} files remain per workspace. Never deletes
 * the active session log file and ignores individual unlink errors (e.g. locked files).
 */
async function pruneOldLogFiles(dirPath: string): Promise<void> {
	try {
		const entries = await fs.promises.readdir(dirPath);
		const managed = entries.filter(isManagedLogFileName);
		if (managed.length <= LOGGING_CONFIG.MAX_RETAINED_FILES) {
			return;
		}

		const withStats = await Promise.all(
			managed.map(async (name) => {
				const fullPath = path.join(dirPath, name);
				try {
					const stat = await fs.promises.stat(fullPath);
					return { name, fullPath, mtimeMs: stat.mtimeMs };
				} catch {
					return { name, fullPath, mtimeMs: 0 };
				}
			})
		);

		// Sort newest first (mtimeMs desc, filename desc tie-breaker).
		withStats.sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));

		const maxRetained = Math.max(1, LOGGING_CONFIG.MAX_RETAINED_FILES);
		const toDelete = withStats.slice(maxRetained);
		for (const item of toDelete) {
			if (item.fullPath === logFilePath) {
				continue;
			}
			try {
				await fs.promises.unlink(item.fullPath);
			} catch {
				// Ignore locked/missing files (e.g. open in another VS Code window).
			}
		}
	} catch {
		// Pruning is best-effort and must never interrupt logging.
	}
}

/**
 * Dispatches any buffered log lines onto the serialized async `writeChain` via
 * `fs.promises.appendFile` so disk I/O stays off the extension-host main thread
 * while preserving strict chronological ordering across rotations.
 */
function enqueuePendingFlush(): void {
	if (flushTimer) {
		clearTimeout(flushTimer);
		flushTimer = undefined;
	}
	if (pendingChunks.length === 0 || !logFilePath) {
		return;
	}

	const targetPath = logFilePath;
	const payload = pendingChunks.join('');
	pendingChunks = [];
	pendingBytes = 0;

	writeChain = writeChain.then(async () => {
		try {
			await fs.promises.appendFile(targetPath, payload, 'utf8');
		} catch (fileError) {
			outputChannel?.appendLine(
				`[${APP_NAME}] Failed to write to log file: ${serializeData(fileError)}`
			);
			if (isDevBuild()) {
				console.error(`[${APP_NAME}] Failed to write to log file:`, fileError);
			}
		}
	});
}

/**
 * Lazily creates the `Zolari` Output Channel and a fresh timestamped session log file
 * inside the workspace-scoped log directory the first time logging becomes active,
 * then kicks off non-blocking retention pruning.
 */
function ensureLogSinksInitialized(): void {
	if (sinksInitialized) {
		return;
	}
	sinksInitialized = true;

	outputChannel = vscode.window.createOutputChannel(APP_NAME);
	contextSubscriptions?.push(outputChannel);

	if (!logDirectoryPath) {
		return;
	}

	try {
		fs.mkdirSync(logDirectoryPath, { recursive: true });
		logFilePath = createUniqueLogFilePath(logDirectoryPath);
		currentLogFileSizeBytes = 0;
		void pruneOldLogFiles(logDirectoryPath);
	} catch (error) {
		logFilePath = undefined;
		currentLogFileSizeBytes = 0;
		outputChannel.appendLine(`[${APP_NAME}] Failed to initialize log file: ${serializeData(error)}`);
		if (isDevBuild()) {
			console.error(`[${APP_NAME}] Failed to initialize log file:`, error);
		}
	}
}

/** Formats the current local time as a zero-padded `HH:MM:SS` string for log prefixes. */
function getTimestamp(): string {
	const now = new Date();
	const hours = String(now.getHours()).padStart(2, '0');
	const minutes = String(now.getMinutes()).padStart(2, '0');
	const seconds = String(now.getSeconds()).padStart(2, '0');
	return `${hours}:${minutes}:${seconds}`;
}

/**
 * Serializes optional log payloads into a readable string for diagnostic output.
 * Extracts stack traces from `Error` instances so failures keep call-site context instead
 * of formatting as `{}` via `JSON.stringify`, and falls back to `String(data)` when
 * serialization throws on circular references or unsupported types.
 *
 * @example
 * serializeData({ count: 3 });
 * serializeData(new Error('Disk full'));
 */
function serializeData(data: unknown): string {
	if (data instanceof Error) {
		return data.stack ?? data.message;
	}
	try {
		return JSON.stringify(data, null, 2);
	} catch {
		return String(data);
	}
}

/** Builds a structured log line with timestamp, severity level, scope, message, and optional serialized payload. */
function formatLine(level: LogLevel, scope: string, message: string, data?: unknown): string {
	const base = `[${getTimestamp()}] [${level}] [${scope}] ${message}`;
	if (data === undefined) {
		return base;
	}
	return `${base}\n${serializeData(data)}`;
}

/**
 * Queues a formatted log line for buffered async persistence, automatically rolling over
 * to a new timestamped log file (and pruning excess old files) whenever appending the
 * entry would exceed {@link LOGGING_CONFIG.MAX_FILE_SIZE_BYTES} (3 MiB).
 */
function enqueueFileWrite(formatted: string, flushImmediately: boolean): void {
	if (!logFilePath) {
		return;
	}

	const entry = `${formatted}\n`;
	const entryBytes = Buffer.byteLength(entry, 'utf8');

	if (
		currentLogFileSizeBytes > 0 &&
		currentLogFileSizeBytes + entryBytes > LOGGING_CONFIG.MAX_FILE_SIZE_BYTES &&
		logDirectoryPath
	) {
		// Flush remaining buffered entries to the previous file before switching targets.
		enqueuePendingFlush();

		const previousLogFilePath = logFilePath;
		logFilePath = createUniqueLogFilePath(logDirectoryPath);
		currentLogFileSizeBytes = 0;
		void pruneOldLogFiles(logDirectoryPath);

		const rotationLine = formatLine(
			'INFO',
			LOG_SCOPES.LOGGER,
			'Rotated log file after exceeding size limit',
			{
				previousLogFilePath,
				logFilePath,
				maxFileSizeBytes: LOGGING_CONFIG.MAX_FILE_SIZE_BYTES,
			}
		);
		outputChannel?.appendLine(rotationLine);
		if (isDevBuild()) {
			console.log(rotationLine);
		}
		const rotationEntry = `${rotationLine}\n`;
		const rotationBytes = Buffer.byteLength(rotationEntry, 'utf8');
		pendingChunks.push(rotationEntry);
		pendingBytes += rotationBytes;
		currentLogFileSizeBytes += rotationBytes;
	}

	pendingChunks.push(entry);
	pendingBytes += entryBytes;
	currentLogFileSizeBytes += entryBytes;

	if (flushImmediately || pendingBytes >= LOGGING_CONFIG.FLUSH_BUFFER_BYTES) {
		enqueuePendingFlush();
	} else if (!flushTimer) {
		flushTimer = setTimeout(enqueuePendingFlush, LOGGING_CONFIG.FLUSH_INTERVAL_MS);
	}
}

/**
 * Emits a log entry built by {@link formatLine} to the VS Code `vscode.OutputChannel`,
 * the buffered async workspace session log file (with 3 MiB rollover and 60-file retention),
 * and (in dev builds only) the developer `console`. Short-circuits when logging is disabled
 * before evaluating any lazy `message` or `data` thunks, and catches thunk/file I/O
 * errors internally so logging never interrupts extension commands.
 *
 * @see {@link initLogger}
 */
function writeLog(level: LogLevel, scope: string, message: LogMessage, data?: LogData): void {
	if (!isLoggingEnabled()) {
		return;
	}

	let resolvedMessage: string;
	try {
		resolvedMessage = typeof message === 'function' ? message() : message;
	} catch (error) {
		resolvedMessage = `[Failed to evaluate log message: ${serializeData(error)}]`;
	}

	let resolvedData: unknown;
	if (typeof data === 'function') {
		try {
			resolvedData = (data as () => unknown)();
		} catch (error) {
			resolvedData = `[Failed to evaluate log payload: ${serializeData(error)}]`;
		}
	} else {
		resolvedData = data;
	}

	const formatted = formatLine(level, scope, resolvedMessage, resolvedData);

	outputChannel?.appendLine(formatted);

	if (isDevBuild()) {
		if (level === 'ERROR') {
			console.error(formatted);
		} else if (level === 'WARN') {
			console.warn(formatted);
		} else {
			console.log(formatted);
		}
	}

	enqueueFileWrite(formatted, level === 'ERROR');
}

/**
 * Initializes Zolari's structured logger and binds lifecycle resources to `context.subscriptions`.
 * - Stores session logs per workspace under `<context.storageUri>/logs/` (falling back to
 *   `<context.logUri>/logs/` when no workspace is open).
 * - Creates a fresh timestamped log file (`<prefix>-YYYYMMDD-HHmmss.log`) for every new
 *   session, rolls over at 3 MiB (`LOGGING_CONFIG.MAX_FILE_SIZE_BYTES`), and retains at most
 *   60 files per workspace (`LOGGING_CONFIG.MAX_RETAINED_FILES`).
 * - Buffers disk writes asynchronously (`fs.promises.appendFile`) so high-frequency streaming
 *   never blocks the extension host; call {@link flushLogger} during `deactivate()`.
 * - Always enabled in development builds (`__DEV__ === true`); disabled by default in
 *   production builds (`zolari.logging.enabled === false`) and toggleable live without reload.
 *
 * @example
 * initLogger(context);
 *
 * @see {@link logger}
 * @see {@link flushLogger}
 * @see https://code.visualstudio.com/api/references/vscode-api#ExtensionContext.storageUri
 */
export function initLogger(context: vscode.ExtensionContext): void {
	if (flushTimer) {
		clearTimeout(flushTimer);
		flushTimer = undefined;
	}
	outputChannel = undefined;
	logFilePath = undefined;
	currentLogFileSizeBytes = 0;
	pendingChunks = [];
	pendingBytes = 0;
	writeChain = Promise.resolve();
	createdSessionPaths.clear();
	sinksInitialized = false;
	logDirectoryPath = resolveLogDirectoryPath(context);
	contextSubscriptions = context.subscriptions;

	if (isDevBuild()) {
		runtimeLoggingEnabled = true;
		ensureLogSinksInitialized();
		writeLog(
			'INFO',
			LOG_SCOPES.LOGGER,
			'Development logger initialized',
			logFilePath
				? {
						logFilePath,
						maxFileSizeBytes: LOGGING_CONFIG.MAX_FILE_SIZE_BYTES,
						maxRetainedFiles: LOGGING_CONFIG.MAX_RETAINED_FILES,
					}
				: undefined
		);
		return;
	}

	runtimeLoggingEnabled = readProductionLoggingSetting();
	if (runtimeLoggingEnabled) {
		ensureLogSinksInitialized();
		writeLog(
			'INFO',
			LOG_SCOPES.LOGGER,
			'Production logger initialized',
			logFilePath
				? {
						logFilePath,
						maxFileSizeBytes: LOGGING_CONFIG.MAX_FILE_SIZE_BYTES,
						maxRetainedFiles: LOGGING_CONFIG.MAX_RETAINED_FILES,
					}
				: undefined
		);
	}

	const configWatcher = vscode.workspace.onDidChangeConfiguration((event) => {
		if (!event.affectsConfiguration(LOGGING_CONFIG.FULL_SETTING_KEY)) {
			return;
		}
		const nextEnabled = readProductionLoggingSetting();
		if (nextEnabled === runtimeLoggingEnabled) {
			return;
		}
		if (nextEnabled) {
			runtimeLoggingEnabled = true;
			ensureLogSinksInitialized();
			writeLog(
				'INFO',
				LOG_SCOPES.LOGGER,
				'Production logging enabled via setting',
				logFilePath
					? {
							logFilePath,
							maxFileSizeBytes: LOGGING_CONFIG.MAX_FILE_SIZE_BYTES,
							maxRetainedFiles: LOGGING_CONFIG.MAX_RETAINED_FILES,
						}
					: undefined
			);
		} else {
			writeLog('INFO', LOG_SCOPES.LOGGER, 'Production logging disabled via setting');
			enqueuePendingFlush();
			runtimeLoggingEnabled = false;
		}
	});
	context.subscriptions.push(configWatcher);
}

/** Returns the workspace-scoped Zolari logs directory path once {@link initLogger} has run. */
export function getLogDirectoryPath(): string | undefined {
	return logDirectoryPath;
}

/** Flushes all buffered async log writes to disk and waits for pending file I/O to finish. */
export async function flushLogger(): Promise<void> {
	enqueuePendingFlush();
	await writeChain;
}

/** Reveals the unified `Zolari` Output Channel in VS Code if logging has been initialized. */
export function showLoggerOutput(preserveFocus = true): void {
	outputChannel?.show(preserveFocus);
}

export const logger = {
	/** Logs a debug-level message with optional eager or lazy structured data via {@link writeLog}. */
	debug(scope: string, message: LogMessage, data?: LogData): void {
		if (!isLoggingEnabled()) {
			return;
		}
		writeLog('DEBUG', scope, message, data);
	},

	/** Logs an info-level message with optional eager or lazy structured data via {@link writeLog}. */
	info(scope: string, message: LogMessage, data?: LogData): void {
		if (!isLoggingEnabled()) {
			return;
		}
		writeLog('INFO', scope, message, data);
	},

	/** Logs a warning-level message with optional eager or lazy structured data via {@link writeLog}. */
	warn(scope: string, message: LogMessage, data?: LogData): void {
		if (!isLoggingEnabled()) {
			return;
		}
		writeLog('WARN', scope, message, data);
	},

	/** Logs an error-level message with optional eager or lazy error details via {@link writeLog}. */
	error(scope: string, message: LogMessage, error?: LogData): void {
		if (!isLoggingEnabled()) {
			return;
		}
		writeLog('ERROR', scope, message, error);
	},
};
