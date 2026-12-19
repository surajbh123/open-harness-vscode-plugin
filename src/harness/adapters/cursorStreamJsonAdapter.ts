import { ChildProcess, spawn } from 'child_process';
import * as crypto from 'crypto';
import { StringDecoder } from 'string_decoder';
import * as vscode from 'vscode';
import { LOG_SCOPES } from '../../constants';
import { logger } from '../../utils/logger/logger';
import {
	buildSpawnEnv,
	buildSpawnSpec,
	probeCommandVersion,
	resolveExecutable,
} from '../executableResolver';
import { redactPayload, type HarnessDiagnosticsChannel } from '../harnessDiagnosticsChannel';
import {
	createDefaultHarnessCapabilities,
	type ApprovalResolution,
	type HarnessCapabilities,
	type HarnessConnectOptions,
	type HarnessId,
	type HarnessProbeResult,
	type HarnessProtocol,
	type HarnessSessionConfig,
	type HarnessSessionInfo,
	type IHarnessAdapter,
	type NormalizedHarnessEvent,
	type NormalizedTurnInput,
	type ResolvedHarnessConfig,
	type UserQuestionResolution,
} from '../harnessTypes';
import { translateToXmlEnvelope } from '../promptContextTranslator';

/**
 * Optional Cursor Agent CLI NDJSON adapter (`cursor-agent -p --output-format stream-json`).
 * Runs one headless CLI invocation per turn with `--resume <chatId>` for multi-turn
 * continuity, parsing `system/init`, `assistant`, `tool_call`, and `result` events.
 */
export class CursorStreamJsonAdapter implements IHarnessAdapter {
	public readonly id: HarnessId;
	public readonly displayName: string;
	public readonly protocol: HarnessProtocol = 'cursor-stream-json';

	private readonly config: ResolvedHarnessConfig;
	private readonly diagnostics: HarnessDiagnosticsChannel;
	private readonly eventEmitter = new vscode.EventEmitter<NormalizedHarnessEvent>();

	private child: ChildProcess | undefined;
	private cwd: string = process.cwd();
	private env: Record<string, string> = {};
	private activeTurnId: string | undefined;
	private sessionInfo: HarnessSessionInfo = {
		sessionId: '',
	};

	/** Creates a Cursor Agent CLI `stream-json` adapter for the given resolved config. */
	public constructor(config: ResolvedHarnessConfig, diagnostics: HarnessDiagnosticsChannel) {
		this.id = config.id;
		this.displayName = config.displayName;
		this.config = config;
		this.diagnostics = diagnostics;
	}

	/** Subscribes to normalized streaming events emitted by this adapter. */
	public onEvent(listener: (event: NormalizedHarnessEvent) => void): vscode.Disposable {
		return this.eventEmitter.event(listener);
	}

	/** Detects whether the `cursor-agent` CLI binary is installed without invoking an LLM. */
	public async probe(): Promise<HarnessProbeResult> {
		const env: NodeJS.ProcessEnv = { ...process.env, ...this.config.env };
		const versionProbe = await probeCommandVersion(this.config.command, ['--version'], 5_000, env);
		if (!versionProbe.executablePath) {
			return {
				id: this.id,
				displayName: this.displayName,
				protocol: this.protocol,
				status: 'missing',
				errorMessage: `Executable "${this.config.command}" not found on PATH.`,
			};
		}
		return {
			id: this.id,
			displayName: this.displayName,
			protocol: this.protocol,
			status: 'available',
			executablePath: versionProbe.executablePath,
			version: versionProbe.version,
		};
	}

	/** Stores workspace connection options and returns Cursor Agent CLI capabilities. */
	public async connect(options: HarnessConnectOptions): Promise<HarnessCapabilities> {
		this.cwd = options.cwd;
		this.env = { ...this.config.env, ...options.env };

		return createDefaultHarnessCapabilities({
			streamingText: true,
			midTurnCancel: true,
			sessionResume: true,
		});
	}

	/** Initializes a new Cursor Agent session container. */
	public async startSession(config: HarnessSessionConfig): Promise<HarnessSessionInfo> {
		this.cwd = config.cwd;
		this.sessionInfo = {
			sessionId: '',
			...(config.modelId ? { currentModelId: config.modelId } : {}),
		};
		this.emitSessionReady();
		return this.sessionInfo;
	}

	/** Reattaches to a persisted Cursor Agent chat ID for subsequent `--resume` turns. */
	public async resumeSession(
		sessionId: string,
		config: HarnessSessionConfig
	): Promise<HarnessSessionInfo> {
		this.cwd = config.cwd;
		this.sessionInfo = {
			...this.sessionInfo,
			sessionId,
		};
		this.emitSessionReady();
		return this.sessionInfo;
	}

	/** Stores model selection overrides for subsequent Cursor Agent invocations. */
	public async setSessionOption(
		_sessionId: string,
		key: 'model' | 'mode' | 'effort' | string,
		value: string | boolean
	): Promise<void> {
		if (key === 'model' && typeof value === 'string') {
			this.sessionInfo = { ...this.sessionInfo, currentModelId: value };
			this.emitSessionReady();
		}
	}

	/** Spawns a `cursor-agent -p --output-format stream-json` turn and streams NDJSON output. */
	public async sendTurn(
		sessionId: string,
		input: NormalizedTurnInput
	): Promise<{ turnId: string }> {
		await this.killChild();

		const turnId = `cursor-turn-${crypto.randomUUID()}`;
		this.activeTurnId = turnId;
		const textPayload = await translateToXmlEnvelope(input);

		const args =
			this.config.args.length > 0
				? [...this.config.args]
				: ['-p', '--output-format', 'stream-json'];

		const resumeId = this.sessionInfo.sessionId || sessionId;
		if (resumeId && !args.includes('--resume')) {
			args.push('--resume', resumeId);
		}
		if (this.sessionInfo.currentModelId && !args.includes('--model')) {
			args.push('--model', this.sessionInfo.currentModelId);
		}
		args.push(textPayload);

		const lookupEnv: NodeJS.ProcessEnv = { ...process.env, ...this.env };
		const resolved = await resolveExecutable(this.config.command, lookupEnv);
		if (!resolved) {
			throw new Error(`Executable "${this.config.command}" not found on PATH.`);
		}
		const spawnSpec = buildSpawnSpec(resolved, args);
		logger.debug(LOG_SCOPES.HARNESS, `[${this.id}] Wire -> prompt`, () =>
			redactPayload({
				sessionId: resumeId,
				turnId,
				modelId: this.sessionInfo.currentModelId,
				text: textPayload,
			})
		);
		const child = spawn(spawnSpec.command, spawnSpec.args, {
			cwd: this.cwd,
			env: buildSpawnEnv(spawnSpec, this.env),
			stdio: ['ignore', 'pipe', 'pipe'],
			shell: false,
			windowsHide: true,
		});
		this.child = child;

		this.eventEmitter.fire({
			type: 'turn.started',
			harnessId: this.id,
			sessionId: resumeId,
			turnId,
		});

		const decoder = new StringDecoder('utf8');
		let stdoutBuffer = '';
		let completedEmitted = false;

		child.stdout?.on('data', (chunk: Buffer) => {
			stdoutBuffer += decoder.write(chunk);
			let newlineIndex = stdoutBuffer.indexOf('\n');
			while (newlineIndex !== -1) {
				const rawLine = stdoutBuffer.slice(0, newlineIndex).trim();
				stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
				if (rawLine.length > 0) {
					const finished = this.handleStdoutLine(rawLine, turnId);
					if (finished) {
						completedEmitted = true;
					}
				}
				newlineIndex = stdoutBuffer.indexOf('\n');
			}
		});

		child.stderr?.on('data', (chunk: Buffer) => {
			const text = chunk.toString('utf8').trim();
			if (text) {
				this.diagnostics.warn(this.id, `[stderr] ${text}`);
			}
		});

		child.on('exit', (code, signal) => {
			if (this.child === child) {
				this.child = undefined;
			}
			if (!completedEmitted && this.activeTurnId === turnId) {
				this.activeTurnId = undefined;
				this.eventEmitter.fire({
					type: 'turn.completed',
					harnessId: this.id,
					sessionId: this.sessionInfo.sessionId,
					turnId,
					status: signal === 'SIGINT' ? 'cancelled' : code === 0 ? 'success' : 'error',
					error:
						code !== 0 && signal !== 'SIGINT'
							? `cursor-agent exited with code ${String(code)}`
							: undefined,
				});
			}
		});

		return { turnId };
	}

	/** Cancels the active `cursor-agent` turn process via `SIGINT`. */
	public async cancelTurn(_sessionId: string, _turnId?: string): Promise<void> {
		if (this.child && !this.child.killed) {
			this.child.kill('SIGINT');
		}
	}

	/** No-op interaction handler (`cursor-agent -p` runs non-interactively). */
	public async resolveInteraction(
		_requestId: string,
		_resolution: ApprovalResolution | UserQuestionResolution
	): Promise<void> {
		// cursor-agent stream-json runs non-interactively.
	}

	/** Terminates any active `cursor-agent` child process and disposes event emitters. */
	public async dispose(): Promise<void> {
		await this.killChild();
		this.eventEmitter.dispose();
	}

	/** Parses a single NDJSON line from `cursor-agent --output-format stream-json`. */
	private handleStdoutLine(line: string, turnId: string): boolean {
		let frame: Record<string, unknown>;
		try {
			frame = JSON.parse(line) as Record<string, unknown>;
		} catch {
			return false;
		}

		const type = typeof frame.type === 'string' ? frame.type : '';
		logger.debug(LOG_SCOPES.HARNESS, `[${this.id}] Wire <- ${type || 'frame'}`, () =>
			redactPayload(frame)
		);
		const frameSessionId =
			(typeof frame.session_id === 'string' && frame.session_id) ||
			(typeof frame.chat_id === 'string' && frame.chat_id) ||
			this.sessionInfo.sessionId;

		if (type === 'system' && frame.subtype === 'init') {
			if (frameSessionId) {
				this.sessionInfo = { ...this.sessionInfo, sessionId: frameSessionId };
				this.emitSessionReady();
			}
			return false;
		}

		if (type === 'assistant') {
			const msg = frame.message as Record<string, unknown> | undefined;
			const content = Array.isArray(msg?.content)
				? (msg.content as Array<Record<string, unknown>>)
				: [];
			for (const block of content) {
				if (block.type === 'text' && typeof block.text === 'string' && block.text.length > 0) {
					this.eventEmitter.fire({
						type: 'assistant.text.delta',
						harnessId: this.id,
						sessionId: frameSessionId,
						turnId,
						delta: block.text,
					});
				}
			}
			return false;
		}

		if (type === 'tool_call') {
			const callId =
				typeof frame.call_id === 'string' ? frame.call_id : `cursor-tool-${crypto.randomUUID()}`;
			const subtype = typeof frame.subtype === 'string' ? frame.subtype : 'started';
			const toolCall = (frame.tool_call ?? {}) as Record<string, unknown>;
			const kind = toolCall.shellToolCall
				? 'command'
				: toolCall.editToolCall
					? 'edit'
					: toolCall.readToolCall
						? 'read'
						: 'other';

			if (subtype === 'completed') {
				this.eventEmitter.fire({
					type: 'tool.completed',
					harnessId: this.id,
					sessionId: frameSessionId,
					turnId,
					toolCallId: callId,
					status: 'completed',
					output: toolCall,
				});
			} else {
				this.eventEmitter.fire({
					type: 'tool.started',
					harnessId: this.id,
					sessionId: frameSessionId,
					turnId,
					toolCallId: callId,
					kind,
					title: Object.keys(toolCall)[0] ?? 'tool_call',
					status: 'running',
					input: toolCall,
				});
			}
			return false;
		}

		if (type === 'result') {
			if (frameSessionId && frameSessionId !== this.sessionInfo.sessionId) {
				this.sessionInfo = { ...this.sessionInfo, sessionId: frameSessionId };
				this.emitSessionReady();
			}
			const usage = frame.usage as Record<string, unknown> | undefined;
			const costUsd =
				typeof frame.total_cost_usd === 'number'
					? frame.total_cost_usd
					: typeof frame.cost_usd === 'number'
						? frame.cost_usd
						: undefined;
			if (usage || costUsd !== undefined) {
				this.eventEmitter.fire({
					type: 'usage.updated',
					harnessId: this.id,
					sessionId: frameSessionId,
					turnId,
					usage: {
						...(usage
							? {
									turnUsage: {
										inputTokens: Number(usage.input_tokens ?? usage.inputTokens ?? 0),
										cachedInputTokens: Number(
											usage.cache_read_input_tokens ??
												usage.cached_input_tokens ??
												usage.cachedInputTokens ??
												0
										),
										outputTokens: Number(usage.output_tokens ?? usage.outputTokens ?? 0),
										...(costUsd !== undefined ? { costUsd } : {}),
									},
								}
							: {}),
						...(costUsd !== undefined ? { costUsd } : {}),
					},
				});
			}
			const isError = frame.is_error === true || frame.subtype === 'error';
			this.activeTurnId = undefined;
			this.eventEmitter.fire({
				type: 'turn.completed',
				harnessId: this.id,
				sessionId: frameSessionId,
				turnId,
				status: isError ? 'error' : 'success',
				finalText: !isError && typeof frame.result === 'string' ? frame.result : undefined,
				error: isError
					? typeof frame.result === 'string'
						? frame.result
						: 'Cursor Agent turn failed'
					: undefined,
			});
			return true;
		}

		return false;
	}

	/** Emits `session.ready` with the latest {@link HarnessSessionInfo}. */
	private emitSessionReady(): void {
		this.eventEmitter.fire({
			type: 'session.ready',
			harnessId: this.id,
			session: this.sessionInfo,
		});
	}

	/** Terminates any active child process safely. */
	private async killChild(): Promise<void> {
		if (!this.child) {
			return;
		}
		const proc = this.child;
		this.child = undefined;
		try {
			if (!proc.killed) {
				proc.kill();
			}
		} catch {
			// Ignore disposal race errors.
		}
	}
}
