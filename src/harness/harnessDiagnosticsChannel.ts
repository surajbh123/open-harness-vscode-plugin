import type * as vscode from 'vscode';
import { LOG_SCOPES } from '../constants';
import { logger, showLoggerOutput } from '../utils/logger/logger';
import { redactPayload, redactSecrets } from '../utils/security/secretRedactor';

export { redactPayload, redactSecrets };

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
