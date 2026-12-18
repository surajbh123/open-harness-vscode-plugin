import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { APP_NAME, DEV_LOG_FILE_NAME, LOG_SCOPES } from '../../constants';

declare global {
	/** Compile-time flag injected by esbuild (`true` in dev builds, `false` in `--production` builds). */
	const __DEV__: boolean | undefined;
}

type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

let outputChannel: vscode.OutputChannel | undefined;
let logFilePath: string | undefined;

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
 * Emits a log entry built by {@link formatLine} to the VS Code `vscode.OutputChannel`,
 * the developer `console`, and the on-disk dev log file via `fs.appendFileSync`.
 * Short-circuits outside `__DEV__` builds and swallows file I/O errors internally so
 * logging never interrupts extension commands.
 *
 * @see {@link initLogger}
 */
function writeLog(level: LogLevel, scope: string, message: string, data?: unknown): void {
	if (typeof __DEV__ === 'undefined' || !__DEV__) {
		return;
	}

	const formatted = formatLine(level, scope, message, data);

	outputChannel?.appendLine(formatted);

	if (level === 'ERROR') {
		console.error(formatted);
	} else if (level === 'WARN') {
		console.warn(formatted);
	} else {
		console.log(formatted);
	}

	if (logFilePath) {
		try {
			fs.appendFileSync(logFilePath, `${formatted}\n`, 'utf8');
		} catch (fileError) {
			console.error(`[${APP_NAME}] Failed to write to dev log file:`, fileError);
		}
	}
}

/**
 * Initializes the `Zolari` output channel via `vscode.window.createOutputChannel` and
 * prepares `zolari-dev.log` inside `context.logUri.fsPath` using `fs.mkdirSync`.
 * Registers the channel on `context.subscriptions` for automatic disposal, disables file
 * logging gracefully if directory creation fails, and no-ops outside `__DEV__` builds.
 *
 * @example
 * initLogger(context);
 *
 * @see {@link logger}
 * @see https://code.visualstudio.com/api/references/vscode-api#ExtensionContext.logUri
 */
export function initLogger(context: vscode.ExtensionContext): void {
	if (typeof __DEV__ === 'undefined' || !__DEV__) {
		return;
	}

	outputChannel = vscode.window.createOutputChannel(APP_NAME);
	context.subscriptions.push(outputChannel);

	try {
		const logDir = context.logUri.fsPath;
		fs.mkdirSync(logDir, { recursive: true });
		logFilePath = path.join(logDir, DEV_LOG_FILE_NAME);
	} catch (error) {
		logFilePath = undefined;
		console.error(`[${APP_NAME}] Failed to initialize dev log file:`, error);
	}

	writeLog('INFO', LOG_SCOPES.LOGGER, 'Development logger initialized', logFilePath ? { logFilePath } : undefined);
}

export const logger = {
	/** Logs a debug-level message with optional structured data via {@link writeLog} in `__DEV__` builds. */
	debug(scope: string, message: string, data?: unknown): void {
		if (typeof __DEV__ === 'undefined' || !__DEV__) {
			return;
		}
		writeLog('DEBUG', scope, message, data);
	},

	/** Logs an info-level message with optional structured data via {@link writeLog} in `__DEV__` builds. */
	info(scope: string, message: string, data?: unknown): void {
		if (typeof __DEV__ === 'undefined' || !__DEV__) {
			return;
		}
		writeLog('INFO', scope, message, data);
	},

	/** Logs a warning-level message with optional structured data via {@link writeLog} in `__DEV__` builds. */
	warn(scope: string, message: string, data?: unknown): void {
		if (typeof __DEV__ === 'undefined' || !__DEV__) {
			return;
		}
		writeLog('WARN', scope, message, data);
	},

	/** Logs an error-level message with optional error details via {@link writeLog} in `__DEV__` builds. */
	error(scope: string, message: string, error?: unknown): void {
		if (typeof __DEV__ === 'undefined' || !__DEV__) {
			return;
		}
		writeLog('ERROR', scope, message, error);
	},
};
