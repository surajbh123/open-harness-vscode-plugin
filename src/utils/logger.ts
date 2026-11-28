import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

declare const __DEV__: boolean | undefined;

type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

let outputChannel: vscode.OutputChannel | undefined;
let logFilePath: string | undefined;

function getTimestamp(): string {
	const now = new Date();
	const hours = String(now.getHours()).padStart(2, '0');
	const minutes = String(now.getMinutes()).padStart(2, '0');
	const seconds = String(now.getSeconds()).padStart(2, '0');
	return `${hours}:${minutes}:${seconds}`;
}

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

function formatLine(level: LogLevel, scope: string, message: string, data?: unknown): string {
	const base = `[${getTimestamp()}] [${level}] [${scope}] ${message}`;
	if (data === undefined) {
		return base;
	}
	return `${base}\n${serializeData(data)}`;
}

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
			console.error('[JarvisChat] Failed to write to dev log file:', fileError);
		}
	}
}

export function initLogger(context: vscode.ExtensionContext): void {
	if (typeof __DEV__ === 'undefined' || !__DEV__) {
		return;
	}

	outputChannel = vscode.window.createOutputChannel('JarvisChat');
	context.subscriptions.push(outputChannel);

	try {
		const logDir = context.logUri.fsPath;
		fs.mkdirSync(logDir, { recursive: true });
		logFilePath = path.join(logDir, 'jarvischat-dev.log');
	} catch (error) {
		logFilePath = undefined;
		console.error('[JarvisChat] Failed to initialize dev log file:', error);
	}

	writeLog('INFO', 'logger', 'Development logger initialized', logFilePath ? { logFilePath } : undefined);
}

export const logger = {
	debug(scope: string, message: string, data?: unknown): void {
		if (typeof __DEV__ === 'undefined' || !__DEV__) {
			return;
		}
		writeLog('DEBUG', scope, message, data);
	},

	info(scope: string, message: string, data?: unknown): void {
		if (typeof __DEV__ === 'undefined' || !__DEV__) {
			return;
		}
		writeLog('INFO', scope, message, data);
	},

	warn(scope: string, message: string, data?: unknown): void {
		if (typeof __DEV__ === 'undefined' || !__DEV__) {
			return;
		}
		writeLog('WARN', scope, message, data);
	},

	error(scope: string, message: string, error?: unknown): void {
		if (typeof __DEV__ === 'undefined' || !__DEV__) {
			return;
		}
		writeLog('ERROR', scope, message, error);
	},
};
