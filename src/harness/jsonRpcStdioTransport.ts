import { ChildProcess, spawn } from 'child_process';
import { StringDecoder } from 'string_decoder';
import { LOG_SCOPES } from '../constants';
import { logger } from '../utils/logger/logger';
import { redactPayload, type HarnessDiagnosticsChannel } from './harnessDiagnosticsChannel';
import { buildSpawnEnv, type SpawnSpec } from './executableResolver';

/** Incoming JSON-RPC 2.0 notification packet without an `id` field. */
export interface JsonRpcNotification {
	method: string;
	params?: unknown;
}

/** Incoming server-to-client JSON-RPC 2.0 request packet expecting a response. */
export interface JsonRpcIncomingRequest {
	id: string | number;
	method: string;
	params?: unknown;
}

/** Structured JSON-RPC 2.0 error object returned in a response envelope. */
export interface JsonRpcErrorObject {
	code: number;
	message: string;
	data?: unknown;
}

/** Error subclass thrown when a remote JSON-RPC peer returns an error response. */
export class JsonRpcRemoteError extends Error {
	public readonly code: number;
	public readonly data?: unknown;

	/** Creates a typed JSON-RPC error preserving the numeric error code and data payload. */
	public constructor(error: JsonRpcErrorObject) {
		super(error.message);
		this.name = 'JsonRpcRemoteError';
		this.code = error.code;
		this.data = error.data;
	}
}

/** Options required to spawn and attach a {@link JsonRpcStdioTransport}. */
export interface JsonRpcStdioTransportOptions {
	harnessId: string;
	spawnSpec: SpawnSpec;
	cwd: string;
	env?: NodeJS.ProcessEnv;
	diagnostics: HarnessDiagnosticsChannel;
	defaultTimeoutMs?: number;
}

interface PendingRequest {
	method: string;
	resolve: (result: unknown) => void;
	reject: (error: Error) => void;
	timer?: NodeJS.Timeout;
}

const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
const GRACEFUL_CLOSE_WAIT_MS = 500;

/**
 * Bidirectional JSON-RPC 2.0 multiplexer over a persistent child process's
 * `stdin`/`stdout` pipes using line-buffered NDJSON framing (`StringDecoder('utf8')`).
 * Supports concurrent outbound requests with timeouts, outbound notifications,
 * inbound notifications, and inbound server-to-client RPC requests (such as
 * ACP `session/request_permission` and `fs/read_text_file`).
 */
export class JsonRpcStdioTransport {
	private readonly harnessId: string;
	private readonly diagnostics: HarnessDiagnosticsChannel;
	private readonly defaultTimeoutMs: number;
	private readonly child: ChildProcess;
	private readonly stdoutDecoder = new StringDecoder('utf8');
	private readonly stderrDecoder = new StringDecoder('utf8');
	private stdoutBuffer = '';
	private stderrBuffer = '';
	private nextRequestId = 1;
	private disposed = false;
	private readonly pendingRequests = new Map<string | number, PendingRequest>();
	private readonly notificationListeners = new Set<(notification: JsonRpcNotification) => void>();
	private readonly exitListeners = new Set<(code: number | null, signal: NodeJS.Signals | null) => void>();
	private requestHandler?: (request: JsonRpcIncomingRequest) => Promise<unknown>;

	/** Spawns the child process and attaches line-buffered `stdout`/`stderr` listeners. */
	public constructor(options: JsonRpcStdioTransportOptions) {
		this.harnessId = options.harnessId;
		this.diagnostics = options.diagnostics;
		this.defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;

		this.diagnostics.info(this.harnessId, 'Spawning stdio harness process', {
			command: options.spawnSpec.command,
			args: options.spawnSpec.args,
			cwd: options.cwd,
		});

		this.child = spawn(options.spawnSpec.command, options.spawnSpec.args, {
			cwd: options.cwd,
			env: buildSpawnEnv(options.spawnSpec, options.env),
			shell: false,
			windowsHide: true,
			stdio: ['pipe', 'pipe', 'pipe'],
		});

		this.attachProcessListeners();
	}

	/** Indicates whether the underlying child process is still running and writable. */
	public isAlive(): boolean {
		return !this.disposed && this.child.exitCode === null && !this.child.killed;
	}

	/** Registers a listener invoked for every inbound JSON-RPC notification. */
	public onNotification(listener: (notification: JsonRpcNotification) => void): () => void {
		this.notificationListeners.add(listener);
		return () => {
			this.notificationListeners.delete(listener);
		};
	}

	/** Registers a listener invoked when the child process exits. */
	public onExit(
		listener: (code: number | null, signal: NodeJS.Signals | null) => void
	): () => void {
		this.exitListeners.add(listener);
		return () => {
			this.exitListeners.delete(listener);
		};
	}

	/** Sets the async handler responsible for replying to server-to-client RPC requests. */
	public setRequestHandler(
		handler?: (request: JsonRpcIncomingRequest) => Promise<unknown>
	): void {
		this.requestHandler = handler;
	}

	/**
	 * Sends a JSON-RPC 2.0 request and resolves with its `result` payload.
	 * Pass `timeoutMs = 0` to disable the timeout (useful for long-running `session/prompt` turns).
	 */
	public sendRequest<TResult = unknown>(
		method: string,
		params?: unknown,
		timeoutMs: number = this.defaultTimeoutMs
	): Promise<TResult> {
		if (!this.isAlive()) {
			return Promise.reject(
				new Error(`Harness "${this.harnessId}" process is not running.`)
			);
		}

		const id = this.nextRequestId++;
		const payload: Record<string, unknown> = {
			jsonrpc: '2.0',
			id,
			method,
		};
		if (params !== undefined) {
			payload.params = params;
		}

		return new Promise<TResult>((resolve, reject) => {
			const pending: PendingRequest = {
				method,
				resolve: resolve as (result: unknown) => void,
				reject,
			};

			if (timeoutMs > 0) {
				pending.timer = setTimeout(() => {
					this.pendingRequests.delete(id);
					reject(
						new Error(
							`JSON-RPC request "${method}" to "${this.harnessId}" timed out after ${timeoutMs}ms.`
						)
					);
				}, timeoutMs);
			}

			this.pendingRequests.set(id, pending);
			try {
				this.writeFrame(payload);
			} catch (error) {
				if (pending.timer) {
					clearTimeout(pending.timer);
				}
				this.pendingRequests.delete(id);
				reject(error instanceof Error ? error : new Error(String(error)));
			}
		});
	}

	/** Sends a fire-and-forget JSON-RPC 2.0 notification over `stdin`. */
	public sendNotification(method: string, params?: unknown): void {
		if (!this.isAlive()) {
			return;
		}
		const payload: Record<string, unknown> = {
			jsonrpc: '2.0',
			method,
		};
		if (params !== undefined) {
			payload.params = params;
		}
		this.writeFrame(payload);
	}

	/** Cleanly closes `stdin`, rejects pending requests, and terminates the child process. */
	public async dispose(): Promise<void> {
		if (this.disposed) {
			return;
		}
		this.disposed = true;
		this.rejectAllPending(new Error(`Harness "${this.harnessId}" transport disposed.`));

		try {
			this.child.stdin?.end();
		} catch {
			// Ignore broken pipe on close.
		}

		if (this.child.exitCode !== null || this.child.killed) {
			return;
		}

		await new Promise<void>((resolve) => {
			let finished = false;
			const done = (): void => {
				if (finished) {
					return;
				}
				finished = true;
				clearTimeout(killTimer);
				resolve();
			};

			this.child.once('exit', done);

			const killTimer = setTimeout(() => {
				try {
					this.child.kill();
				} catch {
					// Process may already have exited.
				}
				done();
			}, GRACEFUL_CLOSE_WAIT_MS);
		});
	}

	/** Attaches `stdout`, `stderr`, `error`, and `exit` listeners to the child process. */
	private attachProcessListeners(): void {
		this.child.stdout?.on('data', (chunk: Buffer) => {
			this.stdoutBuffer += this.stdoutDecoder.write(chunk);
			this.drainStdoutLines();
		});

		this.child.stderr?.on('data', (chunk: Buffer) => {
			this.stderrBuffer += this.stderrDecoder.write(chunk);
			this.drainStderrLines();
		});

		this.child.on('error', (error: Error) => {
			this.diagnostics.error(this.harnessId, 'Child process error', error);
			this.rejectAllPending(error);
		});

		this.child.on('exit', (code, signal) => {
			const remainingOut = this.stdoutDecoder.end();
			if (remainingOut) {
				this.stdoutBuffer += remainingOut;
				this.drainStdoutLines();
			}
			const remainingErr = this.stderrDecoder.end();
			if (remainingErr) {
				this.stderrBuffer += remainingErr;
				this.drainStderrLines();
			}

			this.diagnostics.info(this.harnessId, 'Harness process exited', { code, signal });
			this.rejectAllPending(
				new Error(
					`Harness "${this.harnessId}" exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'null'}).`
				)
			);
			for (const listener of this.exitListeners) {
				listener(code, signal);
			}
		});
	}

	/** Splits buffered `stdout` data by newline and dispatches complete JSON-RPC frames. */
	private drainStdoutLines(): void {
		let newlineIndex = this.stdoutBuffer.indexOf('\n');
		while (newlineIndex !== -1) {
			const rawLine = this.stdoutBuffer.slice(0, newlineIndex).replace(/\r$/, '').trim();
			this.stdoutBuffer = this.stdoutBuffer.slice(newlineIndex + 1);
			if (rawLine.length > 0) {
				this.handleStdoutLine(rawLine);
			}
			newlineIndex = this.stdoutBuffer.indexOf('\n');
		}
	}

	/** Splits buffered `stderr` data by newline and forwards lines to diagnostics. */
	private drainStderrLines(): void {
		let newlineIndex = this.stderrBuffer.indexOf('\n');
		while (newlineIndex !== -1) {
			const line = this.stderrBuffer.slice(0, newlineIndex).replace(/\r$/, '');
			this.stderrBuffer = this.stderrBuffer.slice(newlineIndex + 1);
			this.diagnostics.logStderr(this.harnessId, line);
			newlineIndex = this.stderrBuffer.indexOf('\n');
		}
	}

	/** Parses a single NDJSON line and routes it to response, request, or notification handlers. */
	private handleStdoutLine(line: string): void {
		let parsed: unknown;
		try {
			parsed = JSON.parse(line);
		} catch {
			this.diagnostics.debug(this.harnessId, 'Non-JSON stdout line ignored', { line });
			return;
		}

		if (!parsed || typeof parsed !== 'object') {
			return;
		}

		const message = parsed as Record<string, unknown>;
		const hasId = typeof message.id === 'string' || typeof message.id === 'number';
		const hasMethod = typeof message.method === 'string';

		logger.debug(
			LOG_SCOPES.HARNESS,
			() => {
				const directionLabel = hasMethod
					? `${hasId ? 'request' : 'notification'} ${String(message.method)}`
					: `response #${String(message.id ?? '?')}`;
				return `[${this.harnessId}] Wire <- ${directionLabel}`;
			},
			() => redactPayload(message)
		);

		// Server-to-client request
		if (hasId && hasMethod) {
			void this.handleIncomingRequest({
				id: message.id as string | number,
				method: message.method as string,
				params: message.params,
			});
			return;
		}

		// Response to an outbound client request
		if (hasId && !hasMethod) {
			const id = message.id as string | number;
			const pending = this.pendingRequests.get(id);
			if (!pending) {
				this.diagnostics.debug(this.harnessId, 'Received response for unknown request ID', { id });
				return;
			}
			this.pendingRequests.delete(id);
			if (pending.timer) {
				clearTimeout(pending.timer);
			}
			if (message.error && typeof message.error === 'object') {
				const errObj = message.error as Partial<JsonRpcErrorObject>;
				pending.reject(
					new JsonRpcRemoteError({
						code: typeof errObj.code === 'number' ? errObj.code : -32603,
						message: typeof errObj.message === 'string' ? errObj.message : 'Unknown JSON-RPC error',
						data: errObj.data,
					})
				);
			} else {
				pending.resolve(message.result);
			}
			return;
		}

		// Inbound notification
		if (hasMethod) {
			const notification: JsonRpcNotification = {
				method: message.method as string,
				params: message.params,
			};
			for (const listener of this.notificationListeners) {
				try {
					listener(notification);
				} catch (error) {
					this.diagnostics.error(this.harnessId, 'Notification listener threw', error);
				}
			}
		}
	}

	/** Invokes the registered server-to-client request handler and writes the JSON-RPC reply. */
	private async handleIncomingRequest(request: JsonRpcIncomingRequest): Promise<void> {
		if (!this.requestHandler) {
			this.writeFrame({
				jsonrpc: '2.0',
				id: request.id,
				error: {
					code: -32601,
					message: `Method not implemented: ${request.method}`,
				},
			});
			return;
		}

		try {
			const result = await this.requestHandler(request);
			if (!this.isAlive()) {
				return;
			}
			this.writeFrame({
				jsonrpc: '2.0',
				id: request.id,
				result: result ?? null,
			});
		} catch (error) {
			if (!this.isAlive()) {
				return;
			}
			const rpcError: JsonRpcErrorObject =
				error instanceof JsonRpcRemoteError
					? { code: error.code, message: error.message, data: error.data }
					: {
							code: -32603,
							message: error instanceof Error ? error.message : String(error),
						};
			try {
				this.writeFrame({
					jsonrpc: '2.0',
					id: request.id,
					error: rpcError,
				});
			} catch {
				// Ignore broken pipe if the child exited while formatting the error reply.
			}
		}
	}

	/** Serializes a JSON-RPC frame as a single NDJSON line and writes it to `stdin`. */
	private writeFrame(frame: Record<string, unknown>): void {
		if (!this.child.stdin || this.child.stdin.destroyed) {
			throw new Error(`Harness "${this.harnessId}" stdin is closed.`);
		}
		this.diagnostics.trace(this.harnessId, 'RPC ->', {
			id: frame.id,
			method: frame.method,
		});
		logger.debug(
			LOG_SCOPES.HARNESS,
			() => {
				const label =
					typeof frame.method === 'string'
						? frame.method
						: `response #${String(frame.id ?? '?')}`;
				return `[${this.harnessId}] Wire -> ${label}`;
			},
			() => redactPayload(frame)
		);
		this.child.stdin.write(`${JSON.stringify(frame)}\n`, 'utf8');
	}

	/** Rejects all in-flight RPC promises when the transport closes or crashes. */
	private rejectAllPending(error: Error): void {
		for (const [, pending] of this.pendingRequests) {
			if (pending.timer) {
				clearTimeout(pending.timer);
			}
			pending.reject(error);
		}
		this.pendingRequests.clear();
	}
}
