import type * as vscode from 'vscode';
import { LOG_SCOPES } from '../constants';
import { logger, showLoggerOutput } from '../utils/logger/logger';

/** Regex patterns used to scrub tokens, API keys, and credentials from diagnostic logs. */
const SECRET_PATTERNS: ReadonlyArray<{ pattern: RegExp; replacement: string }> = [
	{
		pattern: /(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi,
		replacement: '$1[REDACTED]',
	},
	{
		pattern: /\b(sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|gh[pou]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{12,}|AKIA[0-9A-Z]{16})\b/g,
		replacement: '[REDACTED_KEY]',
	},
	{
		pattern: /("(?:api_?key|access_?token|refresh_?token|auth_?token|authorization|password|secret|csrf_?token)"\s*:\s*")([^"]+)(")/gi,
		replacement: '$1[REDACTED]$3',
	},
	{
		pattern: /(\b(?:API_KEY|ACCESS_TOKEN|REFRESH_TOKEN|AUTH_TOKEN|OPENAI_API_KEY|ANTHROPIC_API_KEY|GEMINI_API_KEY|GITHUB_TOKEN|ANTIGRAVITY_CSRF_TOKEN)=)([^\s'"]+)/gi,
		replacement: '$1[REDACTED]',
	},
];

/** Regex pattern matching large inline base64 image data URIs so logs stay compact. */
const BASE64_DATA_URI_PATTERN = /(data:[^;,\s"]+;base64,)([A-Za-z0-9+/=]{128,})/g;

/** Redacts known bearer tokens, API keys, and credential assignments from a log string. */
export function redactSecrets(input: string): string {
	let output = input;
	for (const { pattern, replacement } of SECRET_PATTERNS) {
		output = output.replace(pattern, replacement);
	}
	return output;
}

/**
 * Redacts secrets and collapses large base64 data URIs inside an arbitrary JSON-serializable
 * payload for safe structured logging. Falls back to a redacted string when serialization fails.
 */
export function redactPayload(payload: unknown): unknown {
	if (payload === undefined || payload === null) {
		return payload;
	}
	if (payload instanceof Error) {
		return redactSecrets(payload.stack ?? payload.message);
	}
	if (typeof payload === 'string') {
		return redactSecrets(payload).replace(
			BASE64_DATA_URI_PATTERN,
			(_match, prefix: string, data: string) => `${prefix}[BASE64:${data.length} chars]`
		);
	}
	try {
		const sanitizedJson = redactSecrets(JSON.stringify(payload)).replace(
			BASE64_DATA_URI_PATTERN,
			(_match, prefix: string, data: string) => `${prefix}[BASE64:${data.length} chars]`
		);
		return JSON.parse(sanitizedJson) as unknown;
	} catch {
		return redactSecrets(String(payload));
	}
}

/**
 * Secret-redacting harness diagnostics facade over Zolari's unified {@link logger}.
 * Routes all harness discovery, lifecycle transitions, spawn failures, and child-process
 * `stderr` into the single `Zolari` Output Channel and session log file (`zolari-dev.log`
 * in dev builds, `zolari.log` when `zolari.logging.enabled` is enabled in production),
 * evaluating redaction lazily so disabled production logging incurs zero serialization cost.
 */
export class HarnessDiagnosticsChannel implements vscode.Disposable {
	/** Creates a redacting harness diagnostics facade backed by the unified {@link logger}. */
	public constructor(_channelName?: string) {}

	/** Logs a redacted verbose trace line via `logger.debug`. */
	public trace(scope: string, message: string, details?: unknown): void {
		logger.debug(
			LOG_SCOPES.HARNESS,
			() => `[${scope}] ${redactSecrets(message)}`,
			details !== undefined ? () => redactPayload(details) : undefined
		);
	}

	/** Logs a redacted debug message via `logger.debug`. */
	public debug(scope: string, message: string, details?: unknown): void {
		logger.debug(
			LOG_SCOPES.HARNESS,
			() => `[${scope}] ${redactSecrets(message)}`,
			details !== undefined ? () => redactPayload(details) : undefined
		);
	}

	/** Logs a redacted informational message via `logger.info`. */
	public info(scope: string, message: string, details?: unknown): void {
		logger.info(
			LOG_SCOPES.HARNESS,
			() => `[${scope}] ${redactSecrets(message)}`,
			details !== undefined ? () => redactPayload(details) : undefined
		);
	}

	/** Logs a redacted warning message via `logger.warn`. */
	public warn(scope: string, message: string, details?: unknown): void {
		logger.warn(
			LOG_SCOPES.HARNESS,
			() => `[${scope}] ${redactSecrets(message)}`,
			details !== undefined ? () => redactPayload(details) : undefined
		);
	}

	/** Logs a redacted error message via `logger.error`. */
	public error(scope: string, message: string, details?: unknown): void {
		logger.error(
			LOG_SCOPES.HARNESS,
			() => `[${scope}] ${redactSecrets(message)}`,
			details !== undefined ? () => redactPayload(details) : undefined
		);
	}

	/** Logs redacted child-process `stderr` output under the originating harness ID. */
	public logStderr(harnessId: string, text: string): void {
		const trimmed = text.trim();
		if (!trimmed) {
			return;
		}
		logger.warn(LOG_SCOPES.HARNESS, () => `[${harnessId}:stderr] ${redactSecrets(trimmed)}`);
	}

	/** Reveals the unified `Zolari` output channel in VS Code. */
	public show(preserveFocus = true): void {
		showLoggerOutput(preserveFocus);
	}

	/** No-op dispose kept for `vscode.Disposable` compatibility (channel lifecycle is owned by `initLogger`). */
	public dispose(): void {}
}
