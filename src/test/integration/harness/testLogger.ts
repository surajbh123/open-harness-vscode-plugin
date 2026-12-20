import * as fs from 'fs/promises';
import * as path from 'path';
import { LOG_SCOPES } from '../../../constants';
import { logger } from '../../../utils/logger/logger';
import { redactPayload } from '../../../utils/security/secretRedactor';

/** Dedicated structured logger for integration test runs writing to `test-logs/` and stdout. */
export interface IntegrationTestLogger {
	/** Absolute path to the generated `.log` file for this test run. */
	readonly filePath: string;
	/** Logs an informational message with optional redacted structured data. */
	info: (step: string, message: string, data?: unknown) => void;
	/** Logs a warning message with optional redacted structured data. */
	warn: (step: string, message: string, data?: unknown) => void;
	/** Logs an error message with optional redacted structured data. */
	error: (step: string, message: string, data?: unknown) => void;
	/** Logs a standardized banner marking the beginning of an integration step. */
	stepStart: (stepNumber: number, title: string, data?: unknown) => void;
	/** Logs a standardized banner marking completion of an integration step with elapsed time. */
	stepDone: (stepNumber: number, title: string, startedAt: number, data?: unknown) => void;
	/** Flushes all queued async log file writes to disk. */
	flush: () => Promise<void>;
}

/** Formats local time as `YYYYMMDD-HHmmss` for log filenames. */
function formatFileTimestamp(date: Date = new Date()): string {
	const pad = (n: number): string => String(n).padStart(2, '0');
	return (
		`${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-` +
		`${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
	);
}

/** Formats local wall-clock time as `HH:MM:SS` for individual log lines. */
function formatLineTime(date: Date = new Date()): string {
	const pad = (n: number): string => String(n).padStart(2, '0');
	return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Creates a timestamped `.log` file under `<repoRoot>/test-logs/` with serialized async writes. */
export async function createIntegrationTestLogger(
	repoRoot: string,
	suiteSlug = 'integration-workflow'
): Promise<IntegrationTestLogger> {
	const logDir = path.join(repoRoot, 'test-logs');
	await fs.mkdir(logDir, { recursive: true });
	const filePath = path.join(logDir, `${suiteSlug}-${formatFileTimestamp()}.log`);

	let writeChain: Promise<void> = fs.writeFile(
		filePath,
		`=== Zolari Integration Test Run: ${suiteSlug} (${new Date().toISOString()}) ===\n`,
		'utf8'
	);

	const writeEntry = (
		level: 'INFO' | 'WARN' | 'ERROR',
		step: string,
		message: string,
		data?: unknown
	): void => {
		const linePrefix = `[${formatLineTime()}] [${level}] [${step}] ${message}`;
		process.stdout.write(`${linePrefix}\n`);

		let entry = `${linePrefix}\n`;
		if (data !== undefined) {
			try {
				entry += `${JSON.stringify(redactPayload(data), null, 2)}\n`;
			} catch {
				entry += `${String(data)}\n`;
			}
		}
		writeChain = writeChain.then(() => fs.appendFile(filePath, entry, 'utf8'));

		if (level === 'ERROR') {
			logger.error(LOG_SCOPES.SIDE_PANEL, `[IntegrationTest][${step}] ${message}`, data);
		} else if (level === 'WARN') {
			logger.warn(LOG_SCOPES.SIDE_PANEL, `[IntegrationTest][${step}] ${message}`, () => data);
		} else {
			logger.info(LOG_SCOPES.SIDE_PANEL, `[IntegrationTest][${step}] ${message}`, () => data);
		}
	};

	return {
		filePath,
		info: (step, message, data) => writeEntry('INFO', step, message, data),
		warn: (step, message, data) => writeEntry('WARN', step, message, data),
		error: (step, message, data) => writeEntry('ERROR', step, message, data),
		stepStart: (stepNumber, title, data) =>
			writeEntry('INFO', `Step ${stepNumber}`, `START: ${title}`, data),
		stepDone: (stepNumber, title, startedAt, data) =>
			writeEntry('INFO', `Step ${stepNumber}`, `DONE: ${title} (${Date.now() - startedAt}ms)`, data),
		flush: async () => {
			await writeChain;
		},
	};
}
