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
	type HarnessOptionChoice,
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

/** Canonical Antigravity stream-json execution modes exposed in the Mode dropdown. */
const AGY_STREAM_MODES: readonly HarnessOptionChoice[] = [
	{ id: 'plan', label: 'Plan', description: 'Read-only planning without modifying files.' },
	{ id: 'accept-edits', label: 'Accept Edits', description: 'Auto-approve workspace edits.' },
	{ id: 'auto', label: 'Auto', description: 'Autonomous headless execution.' },
];

/** Canonical Antigravity stream-json effort tiers exposed in the Effort dropdown. */
const AGY_STREAM_EFFORTS: readonly HarnessOptionChoice[] = [
	{ id: 'low', label: 'Low' },
	{ id: 'medium', label: 'Medium' },
	{ id: 'high', label: 'High' },
	{ id: 'xhigh', label: 'Extra High' },
	{ id: 'max', label: 'Max' },
];

/**
 * Native Antigravity headless / `--remote-agent` NDJSON stream adapter
 * (`agy --input-format stream-json --output-format stream-json`).
 * Complements `agy acp` (which remains primary for interactive local IDE approvals)
 * by supporting cloud `--remote-agent` sessions and headless batch pipelines.
 */
export class AgyStreamJsonAdapter implements IHarnessAdapter {
	public readonly id: HarnessId;
	public readonly displayName: string;
	public readonly protocol: HarnessProtocol = 'agy-stream-json';

	private readonly config: ResolvedHarnessConfig;
	private readonly diagnostics: HarnessDiagnosticsChannel;
	private readonly eventEmitter = new vscode.EventEmitter<NormalizedHarnessEvent>();

	private child: ChildProcess | undefined;
	private readonly decoder = new StringDecoder('utf8');
	private stdoutBuffer = '';
	private cwd: string = process.cwd();
	private env: Record<string, string> = {};
	private activeTurnId: string | undefined;
	private sessionInfo: HarnessSessionInfo = {
		sessionId: '',
		modes: AGY_STREAM_MODES,
		currentModeId: 'accept-edits',
		effortLevels: AGY_STREAM_EFFORTS,
		currentEffortId: 'medium',
	};

	/** Creates an Antigravity `stream-json` adapter for the given resolved config. */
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

	/** Detects whether the `agy` CLI binary is installed without invoking an LLM. */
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

	/** Stores connection context and reports Antigravity `stream-json` capabilities. */
	public async connect(options: HarnessConnectOptions): Promise<HarnessCapabilities> {
		this.cwd = options.cwd;
		this.env = { ...this.config.env, ...options.env };

		return createDefaultHarnessCapabilities({
			streamingText: true,
			streamingThoughts: true,
			midTurnCancel: true,
			sessionResume: true,
			dynamicModes: true,
			dynamicEffortLevels: true,
			multiRootDirs: true,
			contextWindowUsage: true,
			remoteExecution: true,
		});
	}

	/** Spawns a persistent `agy` stream-json process for a fresh conversation. */
	public async startSession(config: HarnessSessionConfig): Promise<HarnessSessionInfo> {
		this.cwd = config.cwd;
		await this.spawnProcess(config);
		return this.sessionInfo;
	}

	/** Resumes a persisted Antigravity conversation via `--conversation <sessionId>`. */
	public async resumeSession(
		sessionId: string,
		config: HarnessSessionConfig
	): Promise<HarnessSessionInfo> {
		this.cwd = config.cwd;
		await this.spawnProcess(config, sessionId);
		return this.sessionInfo;
	}

	/** Updates selected model, mode, or effort and terminates the idle child so updated CLI flags apply on next turn. */
	public async setSessionOption(
		_sessionId: string,
		key: 'model' | 'mode' | 'effort' | string,
		value: string | boolean
	): Promise<void> {
		if (typeof value !== 'string') {
			return;
		}
		let changed = false;
		if (key === 'model' && this.sessionInfo.currentModelId !== value) {
			this.sessionInfo = { ...this.sessionInfo, currentModelId: value };
			changed = true;
		} else if (key === 'mode' && this.sessionInfo.currentModeId !== value) {
			this.sessionInfo = { ...this.sessionInfo, currentModeId: value };
			changed = true;
		} else if (key === 'effort' && this.sessionInfo.currentEffortId !== value) {
			this.sessionInfo = { ...this.sessionInfo, currentEffortId: value };
			changed = true;
		}
		// agy stream-json reads --model/--mode/--effort only at process spawn time.
		if (changed && this.child && !this.activeTurnId) {
			await this.killChild();
		}
		this.emitSessionReady();
	}

	/** Sends a normalized user prompt frame (`{"event":"user",...}`) over `stdin`. */
	public async sendTurn(
		sessionId: string,
		input: NormalizedTurnInput
	): Promise<{ turnId: string }> {
		if (!this.child || this.child.killed) {
			const resumeId = input.historyTransfer?.mode === 'full' ? undefined : sessionId || undefined;
			await this.spawnProcess(
				{
					cwd: this.cwd,
					modelId: this.sessionInfo.currentModelId,
					modeId: this.sessionInfo.currentModeId,
					effortId: this.sessionInfo.currentEffortId,
				},
				resumeId
			);
		}
		const turnId = `agy-stream-turn-${crypto.randomUUID()}`;
		this.activeTurnId = turnId;
		const currentTurnXml = await translateToXmlEnvelope(input);
		const textPayload = input.historyTransfer
			? `${input.historyTransfer.xmlEnvelope}\n\n${currentTurnXml}`
			: currentTurnXml;

		this.eventEmitter.fire({
			type: 'turn.started',
			harnessId: this.id,
			sessionId: this.sessionInfo.sessionId || sessionId,
			turnId,
		});

		if (this.child?.stdin && !this.child.stdin.destroyed) {
			const frame = { event: 'user', message: { content: textPayload } };
			logger.debug(LOG_SCOPES.HARNESS, `[${this.id}] Wire -> user`, () => redactPayload(frame));
			this.child.stdin.write(`${JSON.stringify(frame)}\n`);
		}

		return { turnId };
	}

	/** Cancels the currently active headless stream turn by interrupting the process. */
	public async cancelTurn(_sessionId: string, _turnId?: string): Promise<void> {
		if (this.child && !this.child.killed) {
			this.child.kill('SIGINT');
		}
	}

	/** No-op interaction handler (headless `stream-json` uses static permission modes). */
	public async resolveInteraction(
		_requestId: string,
		_resolution: ApprovalResolution | UserQuestionResolution
	): Promise<void> {
		// Headless agy stream-json evaluates permissions statically via --mode / --settings.
	}

	/** Closes `stdin` and terminates the underlying `agy` child process. */
	public async dispose(): Promise<void> {
		await this.killChild();
		this.eventEmitter.dispose();
	}

	/** Spawns `agy --input-format stream-json --output-format stream-json` with configured flags. */
	private async spawnProcess(
		config: HarnessSessionConfig,
		resumeConversationId?: string
	): Promise<void> {
		await this.killChild();

		const args =
			this.config.args.length > 0
				? [...this.config.args]
				: ['--input-format', 'stream-json', '--output-format', 'stream-json'];

		const model = config.modelId ?? this.config.defaults.model ?? this.sessionInfo.currentModelId;
		const mode = config.modeId ?? this.config.defaults.mode ?? this.sessionInfo.currentModeId;
		const effort =
			config.effortId ?? this.config.defaults.effort ?? this.sessionInfo.currentEffortId;

		if (model && !args.includes('--model')) {
			args.push('--model', model);
		}
		if (mode && !args.includes('--mode')) {
			args.push('--mode', mode);
		}
		if (effort && !args.includes('--effort')) {
			args.push('--effort', effort);
		}
		if (resumeConversationId && !args.includes('--conversation')) {
			args.push('--conversation', resumeConversationId);
		}
		for (const dir of config.additionalDirectories ?? []) {
			args.push('--add-dir', dir);
		}

		const lookupEnv: NodeJS.ProcessEnv = { ...process.env, ...this.env };
		const resolved = await resolveExecutable(this.config.command, lookupEnv);
		if (!resolved) {
			throw new Error(`Executable "${this.config.command}" not found on PATH.`);
		}
		const spawnSpec = buildSpawnSpec(resolved, args);
		const child = spawn(spawnSpec.command, spawnSpec.args, {
			cwd: this.cwd,
			env: buildSpawnEnv(spawnSpec, this.env),
			stdio: ['pipe', 'pipe', 'pipe'],
			shell: false,
			windowsHide: true,
		});
		this.child = child;
		this.stdoutBuffer = '';

		this.sessionInfo = {
			...this.sessionInfo,
			sessionId: resumeConversationId ?? `agy-stream-${crypto.randomUUID()}`,
			...(model ? { currentModelId: model } : {}),
			...(mode ? { currentModeId: mode } : {}),
			...(effort ? { currentEffortId: effort } : {}),
		};

		child.stdout?.on('data', (chunk: Buffer) => {
			this.stdoutBuffer += this.decoder.write(chunk);
			let newlineIndex = this.stdoutBuffer.indexOf('\n');
			while (newlineIndex !== -1) {
				const rawLine = this.stdoutBuffer.slice(0, newlineIndex).trim();
				this.stdoutBuffer = this.stdoutBuffer.slice(newlineIndex + 1);
				if (rawLine.length > 0) {
					this.handleStdoutLine(rawLine);
				}
				newlineIndex = this.stdoutBuffer.indexOf('\n');
			}
		});

		child.stderr?.on('data', (chunk: Buffer) => {
			const text = chunk.toString('utf8').trim();
			if (text) {
				this.diagnostics.warn(this.id, `[stderr] ${text}`);
			}
		});

		child.on('exit', (code, signal) => {
			this.diagnostics.info(this.id, 'agy stream-json process exited', { code, signal });
			if (this.activeTurnId) {
				const turnId = this.activeTurnId;
				this.activeTurnId = undefined;
				this.eventEmitter.fire({
					type: 'turn.completed',
					harnessId: this.id,
					sessionId: this.sessionInfo.sessionId,
					turnId,
					status: signal === 'SIGINT' ? 'cancelled' : code === 0 ? 'success' : 'error',
					error:
						code !== 0 && signal !== 'SIGINT'
							? `agy stream-json exited with code ${String(code)}`
							: undefined,
				});
			}
		});

		this.emitSessionReady();
	}

	/** Parses a single NDJSON line from `agy --output-format stream-json`. */
	private handleStdoutLine(line: string): void {
		let frame: Record<string, unknown>;
		try {
			frame = JSON.parse(line) as Record<string, unknown>;
		} catch {
			return;
		}

		const eventType = typeof frame.event === 'string' ? frame.event : '';
		logger.debug(LOG_SCOPES.HARNESS, `[${this.id}] Wire <- ${eventType || 'frame'}`, () =>
			redactPayload(frame)
		);
		const convId =
			(typeof frame.conversation_id === 'string' && frame.conversation_id) ||
			this.sessionInfo.sessionId;
		const turnId = this.activeTurnId ?? 'agy-stream-turn';

		if (eventType === 'init') {
			this.sessionInfo = {
				...this.sessionInfo,
				sessionId: convId,
			};
			this.emitSessionReady();
			return;
		}

		if (eventType === 'step_update') {
			const step = frame.step_update as Record<string, unknown> | undefined;
			if (!step) {
				return;
			}
			const textDelta = typeof step.text_delta === 'string' ? step.text_delta : '';
			const thoughtDelta =
				typeof step.thought_delta === 'string'
					? step.thought_delta
					: typeof step.thinking_delta === 'string'
						? step.thinking_delta
						: '';

			if (thoughtDelta) {
				this.eventEmitter.fire({
					type: 'assistant.thought.delta',
					harnessId: this.id,
					sessionId: convId,
					turnId,
					delta: thoughtDelta,
				});
			}
			if (textDelta) {
				this.eventEmitter.fire({
					type: 'assistant.text.delta',
					harnessId: this.id,
					sessionId: convId,
					turnId,
					delta: textDelta,
				});
			}
			return;
		}

		if (eventType === 'result') {
			const res = frame.result as Record<string, unknown> | undefined;
			const usage = res?.usage as Record<string, unknown> | undefined;
			if (usage) {
				const uncachedInput = Number(usage.input_tokens ?? 0);
				const cachedInputTokens = Number(usage.cache_read_tokens ?? 0);
				const cacheWriteTokens = Number(
					usage.cache_write_tokens ?? usage.cache_creation_tokens ?? 0
				);
				this.eventEmitter.fire({
					type: 'usage.updated',
					harnessId: this.id,
					sessionId: convId,
					turnId,
					usage: {
						turnUsage: {
							inputTokens: uncachedInput + cachedInputTokens + cacheWriteTokens,
							cachedInputTokens,
							outputTokens: Number(usage.output_tokens ?? 0),
						},
					},
				});
			}

			const rawStatus = typeof res?.status === 'string' ? res.status.toUpperCase() : 'SUCCESS';
			const status =
				rawStatus === 'CANCELLED'
					? 'cancelled'
					: rawStatus === 'SUCCESS'
						? 'success'
						: 'error';
			this.activeTurnId = undefined;
			this.eventEmitter.fire({
				type: 'turn.completed',
				harnessId: this.id,
				sessionId: convId,
				turnId,
				status,
				finalText: typeof res?.response === 'string' ? res.response : undefined,
				error:
					status === 'error'
						? typeof res?.error === 'string'
							? res.error
							: `Antigravity stream turn failed (${rawStatus})`
						: undefined,
			});
		}
	}

	/** Emits `session.ready` with the latest {@link HarnessSessionInfo}. */
	private emitSessionReady(): void {
		this.eventEmitter.fire({
			type: 'session.ready',
			harnessId: this.id,
			session: this.sessionInfo,
		});
	}

	/** Terminates any running `agy` stream-json process safely. */
	private async killChild(): Promise<void> {
		if (!this.child) {
			return;
		}
		const proc = this.child;
		this.child = undefined;
		try {
			proc.stdin?.end();
			if (!proc.killed) {
				proc.kill();
			}
		} catch {
			// Ignore disposal race errors.
		}
	}
}
