import { ChildProcess, spawn } from 'child_process';
import * as crypto from 'crypto';
import * as os from 'os';
import * as path from 'path';
import { StringDecoder } from 'string_decoder';
import * as vscode from 'vscode';
import { LOG_SCOPES } from '../../constants';
import type { ToolCallKind, ToolCallLocation } from '../../stateStore/messageStore';
import { logger } from '../../utils/logger/logger';
import {
	buildSpawnEnv,
	buildSpawnSpec,
	probeCommandVersion,
	resolveExecutable,
	type ResolvedExecutable,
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

/** Narrow unknown values into plain key-value records. */
function asRecord(value: unknown): Record<string, unknown> | undefined {
	return value && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

/** Extracts a non-empty string field or returns `undefined`. */
function asString(value: unknown): string | undefined {
	return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Extracts a finite numeric value or returns `undefined`. */
function asNumber(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Classifies a Goose tool name (such as `developer__shell` or `developer__text_editor`) into a Zolari {@link ToolCallKind}. */
function classifyGooseToolKind(toolName: string, args?: Record<string, unknown>): ToolCallKind {
	const lower = toolName.toLowerCase();
	if (
		lower.includes('shell') ||
		lower.includes('bash') ||
		lower.includes('terminal') ||
		lower.includes('exec') ||
		lower.includes('command')
	) {
		return 'command';
	}
	if (lower.includes('text_editor')) {
		const subCommand = asString(args?.command)?.toLowerCase();
		if (subCommand === 'view' || subCommand === 'read') {
			return 'read';
		}
		return 'edit';
	}
	if (
		lower.includes('edit') ||
		lower.includes('write') ||
		lower.includes('patch') ||
		lower.includes('replace') ||
		lower.includes('create_file')
	) {
		return 'edit';
	}
	if (
		lower.includes('read') ||
		lower.includes('view') ||
		lower.includes('cat') ||
		lower.includes('open')
	) {
		return 'read';
	}
	if (
		lower.includes('search') ||
		lower.includes('grep') ||
		lower.includes('find') ||
		lower.includes('glob') ||
		lower.includes('list')
	) {
		return 'search';
	}
	if (lower.includes('__')) {
		return 'mcp';
	}
	return 'other';
}

/** Extracts workspace file locations from Goose tool arguments when present. */
function extractToolLocations(args?: Record<string, unknown>): ToolCallLocation[] | undefined {
	if (!args) {
		return undefined;
	}
	const filePath =
		asString(args.path) ??
		asString(args.file_path) ??
		asString(args.filePath) ??
		asString(args.target_file);
	if (!filePath) {
		return undefined;
	}
	const line = asNumber(args.line) ?? asNumber(args.start_line) ?? asNumber(args.startLine);
	return [{ path: filePath, ...(line !== undefined ? { line } : {}) }];
}

/** Flattens a Goose `toolResult.value` payload into readable text when structured as content blocks. */
function extractToolOutput(value: unknown): unknown {
	if (Array.isArray(value)) {
		const texts: string[] = [];
		for (const item of value) {
			const record = asRecord(item);
			const text = asString(record?.text);
			if (text) {
				texts.push(text);
			}
		}
		if (texts.length > 0) {
			return texts.join('\n');
		}
	}
	return value;
}

/** Returns standard Goose Desktop and CLI fallback binary paths when `goose` is not on `PATH`. */
function getGooseFallbackPaths(env: NodeJS.ProcessEnv): string[] {
	const homeDir = os.homedir();
	if (process.platform === 'win32') {
		const localAppData = env.LOCALAPPDATA ?? path.join(homeDir, 'AppData', 'Local');
		const programFiles = env.ProgramFiles ?? 'C:\\Program Files';
		return [
			path.join(localAppData, 'Programs', 'Goose', 'resources', 'bin', 'goose.exe'),
			path.join(programFiles, 'Goose', 'resources', 'bin', 'goose.exe'),
			path.join(homeDir, '.local', 'bin', 'goose.exe'),
		];
	}
	if (process.platform === 'darwin') {
		return [
			'/Applications/Goose.app/Contents/Resources/bin/goose',
			path.join(homeDir, 'Applications', 'Goose.app', 'Contents', 'Resources', 'bin', 'goose'),
			path.join(homeDir, '.local', 'bin', 'goose'),
		];
	}
	return [path.join(homeDir, '.local', 'bin', 'goose')];
}

/** Resolves the Goose CLI executable from `PATH` or standard Goose Desktop/CLI install locations. */
async function resolveGooseExecutable(
	command: string,
	env: NodeJS.ProcessEnv
): Promise<ResolvedExecutable | undefined> {
	const direct = await resolveExecutable(command, env);
	if (direct) {
		return direct;
	}
	if (command.trim().toLowerCase() !== 'goose') {
		return undefined;
	}
	for (const candidate of getGooseFallbackPaths(env)) {
		const resolved = await resolveExecutable(candidate, env);
		if (resolved) {
			return resolved;
		}
	}
	return undefined;
}

/** Detects whether a Goose CLI error indicates missing provider configuration or authentication. */
function isGooseAuthError(message: string): boolean {
	return /api[_ -]?key|unauthenticated|unauthorized|not configured|goose configure|provider.*required|invalid.*token|login/i.test(
		message
	);
}

/**
 * Goose CLI NDJSON adapter (`goose run --output-format stream-json`).
 * Runs one headless CLI invocation per turn, delivers XML-wrapped prompts over `stdin`
 * (`-i -`) to avoid OS command-line length limits, maintains multi-turn continuity via
 * `--name <sessionId>` + `--resume`, and normalizes Goose streaming JSON events into
 * Zolari {@link NormalizedHarnessEvent} streams.
 *
 * @see https://goose-docs.ai/
 */
export class GooseStreamJsonAdapter implements IHarnessAdapter {
	public readonly id: HarnessId;
	public readonly displayName: string;
	public readonly protocol: HarnessProtocol = 'goose-stream-json';

	private readonly config: ResolvedHarnessConfig;
	private readonly diagnostics: HarnessDiagnosticsChannel;
	private readonly eventEmitter = new vscode.EventEmitter<NormalizedHarnessEvent>();

	private child: ChildProcess | undefined;
	private cwd: string = process.cwd();
	private env: Record<string, string> = {};
	private activeTurnId: string | undefined;
	private hasExistingSession = false;
	private sessionInfo: HarnessSessionInfo = {
		sessionId: '',
	};

	/** Creates a Goose CLI `stream-json` adapter for the given resolved config. */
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

	/** Detects whether the `goose` CLI binary is installed (on `PATH` or in Goose Desktop) without invoking an LLM. */
	public async probe(): Promise<HarnessProbeResult> {
		const env: NodeJS.ProcessEnv = { ...process.env, ...this.config.env };
		const resolved = await resolveGooseExecutable(this.config.command, env);
		if (!resolved) {
			return {
				id: this.id,
				displayName: this.displayName,
				protocol: this.protocol,
				status: 'missing',
				errorMessage: `Executable "${this.config.command}" not found on PATH.`,
			};
		}
		const versionProbe = await probeCommandVersion(resolved.executablePath, ['--version'], 5_000, env);
		return {
			id: this.id,
			displayName: this.displayName,
			protocol: this.protocol,
			status: 'available',
			executablePath: versionProbe.executablePath ?? resolved.executablePath,
			version: versionProbe.version,
		};
	}

	/** Stores workspace connection options and returns Goose CLI `stream-json` capabilities. */
	public async connect(options: HarnessConnectOptions): Promise<HarnessCapabilities> {
		this.cwd = options.cwd;
		this.env = { ...this.config.env, ...options.env };

		return createDefaultHarnessCapabilities({
			streamingText: true,
			streamingThoughts: true,
			midTurnCancel: true,
			sessionResume: true,
		});
	}

	/** Initializes a new named Goose session so follow-up turns can resume it deterministically. */
	public async startSession(config: HarnessSessionConfig): Promise<HarnessSessionInfo> {
		this.cwd = config.cwd;
		this.hasExistingSession = false;
		this.sessionInfo = {
			sessionId: `zolari-${crypto.randomUUID()}`,
			...(config.modelId ? { currentModelId: config.modelId } : {}),
		};
		this.emitSessionReady();
		return this.sessionInfo;
	}

	/** Reattaches to a persisted Goose session name for subsequent `--name <id> --resume` turns. */
	public async resumeSession(
		sessionId: string,
		config: HarnessSessionConfig
	): Promise<HarnessSessionInfo> {
		this.cwd = config.cwd;
		this.hasExistingSession = sessionId.length > 0;
		this.sessionInfo = {
			...this.sessionInfo,
			sessionId: sessionId || `zolari-${crypto.randomUUID()}`,
			...(config.modelId ? { currentModelId: config.modelId } : {}),
		};
		this.emitSessionReady();
		return this.sessionInfo;
	}

	/** Stores model selection overrides forwarded via `--model` on subsequent Goose runs. */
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

	/**
	 * Spawns `goose run --output-format stream-json`, pipes the XML-wrapped prompt via `stdin`
	 * (`-i -`), and streams normalized NDJSON events until the turn completes.
	 */
	public async sendTurn(
		sessionId: string,
		input: NormalizedTurnInput
	): Promise<{ turnId: string }> {
		await this.killChild();

		const turnId = `goose-turn-${crypto.randomUUID()}`;
		this.activeTurnId = turnId;
		const currentTurnXml = await translateToXmlEnvelope(input);
		const textPayload = input.historyTransfer
			? `${input.historyTransfer.xmlEnvelope}\n\n${currentTurnXml}`
			: currentTurnXml;

		if (input.historyTransfer?.mode === 'full') {
			this.hasExistingSession = false;
			this.sessionInfo = {
				...this.sessionInfo,
				sessionId: `zolari-${crypto.randomUUID()}`,
			};
		}

		const effectiveSessionId = this.sessionInfo.sessionId || sessionId || `zolari-${crypto.randomUUID()}`;
		if (effectiveSessionId !== this.sessionInfo.sessionId) {
			this.sessionInfo = { ...this.sessionInfo, sessionId: effectiveSessionId };
		}

		const args =
			this.config.args.length > 0
				? [...this.config.args]
				: ['run', '--output-format', 'stream-json'];

		if (!args.includes('--name') && !args.includes('-n')) {
			args.push('--name', effectiveSessionId);
		}
		if (this.hasExistingSession && !args.includes('--resume') && !args.includes('-r')) {
			args.push('--resume');
		}
		if (this.sessionInfo.currentModelId && !args.includes('--model')) {
			args.push('--model', this.sessionInfo.currentModelId);
		}
		const hasInstructionFlag =
			args.includes('-i') ||
			args.includes('--instructions') ||
			args.includes('-t') ||
			args.includes('--text');
		if (!hasInstructionFlag) {
			args.push('-i', '-');
		}

		const lookupEnv: NodeJS.ProcessEnv = { ...process.env, ...this.env };
		const resolved = await resolveGooseExecutable(this.config.command, lookupEnv);
		if (!resolved) {
			throw new Error(`Executable "${this.config.command}" not found on PATH.`);
		}
		const spawnSpec = buildSpawnSpec(resolved, args);
		logger.debug(LOG_SCOPES.HARNESS, `[${this.id}] Wire -> prompt`, () =>
			redactPayload({
				sessionId: effectiveSessionId,
				turnId,
				resume: this.hasExistingSession,
				modelId: this.sessionInfo.currentModelId,
				text: textPayload,
			})
		);

		const child = spawn(spawnSpec.command, spawnSpec.args, {
			cwd: this.cwd,
			env: buildSpawnEnv(spawnSpec, this.env),
			stdio: ['pipe', 'pipe', 'pipe'],
			shell: false,
			windowsHide: true,
		});
		this.child = child;
		this.hasExistingSession = true;

		// Prevent unhandled EPIPE errors if the child exits before consuming stdin.
		child.stdin?.on('error', () => {
			// Ignore broken pipe during early exit.
		});
		child.stdin?.end(textPayload, 'utf8');

		this.eventEmitter.fire({
			type: 'turn.started',
			harnessId: this.id,
			sessionId: effectiveSessionId,
			turnId,
		});

		const decoder = new StringDecoder('utf8');
		let stdoutBuffer = '';
		let completedEmitted = false;
		let stderrSummary = '';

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
				stderrSummary = stderrSummary ? `${stderrSummary}\n${text}` : text;
				this.diagnostics.warn(this.id, `[stderr] ${text}`);
			}
		});

		child.on('exit', (code, signal) => {
			const trailing = (stdoutBuffer + decoder.end()).trim();
			if (trailing.length > 0) {
				const finished = this.handleStdoutLine(trailing, turnId);
				if (finished) {
					completedEmitted = true;
				}
			}

			if (this.child === child) {
				this.child = undefined;
			}
			if (!completedEmitted && this.activeTurnId === turnId) {
				this.activeTurnId = undefined;
				const isCancelled = signal === 'SIGINT';
				const isError = !isCancelled && code !== 0;
				const errorMessage = isError
					? stderrSummary || `goose exited with code ${String(code)}`
					: undefined;
				if (errorMessage && isGooseAuthError(errorMessage)) {
					this.emitAuthRequired(errorMessage);
				}
				this.eventEmitter.fire({
					type: 'turn.completed',
					harnessId: this.id,
					sessionId: this.sessionInfo.sessionId,
					turnId,
					status: isCancelled ? 'cancelled' : isError ? 'error' : 'success',
					error: errorMessage,
				});
			}
		});

		return { turnId };
	}

	/** Cancels the active `goose` turn process via `SIGINT`. */
	public async cancelTurn(_sessionId: string, _turnId?: string): Promise<void> {
		if (this.child && !this.child.killed) {
			this.child.kill('SIGINT');
		}
	}

	/** No-op interaction handler (`goose run --output-format stream-json` runs non-interactively). */
	public async resolveInteraction(
		_requestId: string,
		_resolution: ApprovalResolution | UserQuestionResolution
	): Promise<void> {
		// goose run stream-json executes non-interactively.
	}

	/** Terminates any active `goose` child process and disposes event emitters. */
	public async dispose(): Promise<void> {
		await this.killChild();
		this.eventEmitter.dispose();
	}

	/** Parses a single NDJSON line from `goose run --output-format stream-json`. */
	private handleStdoutLine(line: string, turnId: string): boolean {
		let frame: Record<string, unknown>;
		try {
			const parsed = JSON.parse(line) as unknown;
			const record = asRecord(parsed);
			if (!record) {
				return false;
			}
			frame = record;
		} catch {
			return false;
		}

		const type = asString(frame.type) ?? '';
		logger.debug(LOG_SCOPES.HARNESS, `[${this.id}] Wire <- ${type || 'frame'}`, () =>
			redactPayload(frame)
		);

		const dataRecord = asRecord(frame.data);
		const frameSessionId =
			asString(frame.session_id) ??
			asString(frame.sessionId) ??
			asString(dataRecord?.session_id) ??
			this.sessionInfo.sessionId;

		if (type === 'session.init' || type === 'system') {
			if (frameSessionId && frameSessionId !== this.sessionInfo.sessionId) {
				this.sessionInfo = { ...this.sessionInfo, sessionId: frameSessionId };
				this.emitSessionReady();
			}
			return false;
		}

		if (type === 'message' || (!type && (frame.role !== undefined || frame.content !== undefined))) {
			const messageObj = asRecord(frame.message) ?? frame;
			this.handleMessageObject(messageObj, frameSessionId, turnId);
			return false;
		}

		if (type === 'tool_call') {
			const callId =
				asString(frame.id) ?? asString(frame.call_id) ?? `goose-tool-${crypto.randomUUID()}`;
			const toolName = asString(frame.name) ?? 'tool_call';
			const toolArgs = asRecord(frame.arguments);
			this.eventEmitter.fire({
				type: 'tool.started',
				harnessId: this.id,
				sessionId: frameSessionId,
				turnId,
				toolCallId: callId,
				kind: classifyGooseToolKind(toolName, toolArgs),
				title: toolName,
				status: 'running',
				input: toolArgs ?? frame.arguments,
				locations: extractToolLocations(toolArgs),
			});
			return false;
		}

		if (type === 'tool_response') {
			const callId =
				asString(frame.id) ?? asString(frame.call_id) ?? `goose-tool-${crypto.randomUUID()}`;
			const isFailed = frame.is_error === true || frame.status === 'error';
			this.eventEmitter.fire({
				type: 'tool.completed',
				harnessId: this.id,
				sessionId: frameSessionId,
				turnId,
				toolCallId: callId,
				status: isFailed ? 'failed' : 'completed',
				output: extractToolOutput(frame.output ?? frame.result ?? frame.content),
			});
			return false;
		}

		if (type === 'notification') {
			this.diagnostics.debug(this.id, 'Goose notification', frame);
			return false;
		}

		if (type === 'error') {
			const errorMessage =
				asString(frame.error) ?? asString(frame.message) ?? 'Goose turn failed';
			if (isGooseAuthError(errorMessage)) {
				this.emitAuthRequired(errorMessage);
			}
			this.activeTurnId = undefined;
			this.eventEmitter.fire({
				type: 'turn.completed',
				harnessId: this.id,
				sessionId: frameSessionId,
				turnId,
				status: 'error',
				error: errorMessage,
			});
			return true;
		}

		if (type === 'complete' || type === 'session.complete' || type === 'result') {
			this.emitUsageIfPresent(frame, frameSessionId, turnId);
			const metadata = asRecord(frame.metadata);
			const isError =
				frame.is_error === true ||
				frame.status === 'error' ||
				metadata?.status === 'error';
			this.activeTurnId = undefined;
			this.eventEmitter.fire({
				type: 'turn.completed',
				harnessId: this.id,
				sessionId: frameSessionId,
				turnId,
				status: isError ? 'error' : 'success',
				finalText: !isError ? asString(frame.result) : undefined,
				error: isError
					? (asString(frame.error) ?? asString(frame.result) ?? 'Goose turn failed')
					: undefined,
			});
			return true;
		}

		return false;
	}

	/** Normalizes a Goose `Message` envelope containing text, thinking, toolRequest, or toolResponse blocks. */
	private handleMessageObject(
		messageObj: Record<string, unknown>,
		sessionId: string,
		turnId: string
	): void {
		const role = asString(messageObj.role)?.toLowerCase() ?? 'assistant';
		const rawContent = messageObj.content;

		if (typeof rawContent === 'string') {
			if (role !== 'user' && rawContent.length > 0) {
				this.eventEmitter.fire({
					type: 'assistant.text.delta',
					harnessId: this.id,
					sessionId,
					turnId,
					delta: rawContent,
				});
			}
			return;
		}

		if (!Array.isArray(rawContent)) {
			return;
		}

		for (const item of rawContent) {
			const block = asRecord(item);
			if (!block) {
				continue;
			}
			const blockType = asString(block.type) ?? '';

			if (blockType === 'text') {
				const text = asString(block.text);
				if (role !== 'user' && text) {
					this.eventEmitter.fire({
						type: 'assistant.text.delta',
						harnessId: this.id,
						sessionId,
						turnId,
						delta: text,
					});
				}
				continue;
			}

			if (blockType === 'thinking' || blockType === 'redactedThinking') {
				const thought = asString(block.thinking) ?? asString(block.text);
				if (thought) {
					this.eventEmitter.fire({
						type: 'assistant.thought.delta',
						harnessId: this.id,
						sessionId,
						turnId,
						delta: thought,
					});
				}
				continue;
			}

			if (blockType === 'toolRequest') {
				const callId = asString(block.id) ?? `goose-tool-${crypto.randomUUID()}`;
				const toolCall = asRecord(block.toolCall);
				const toolValue = asRecord(toolCall?.value) ?? toolCall;
				const toolName = asString(toolValue?.name) ?? 'tool_call';
				const toolArgs = asRecord(toolValue?.arguments);
				this.eventEmitter.fire({
					type: 'tool.started',
					harnessId: this.id,
					sessionId,
					turnId,
					toolCallId: callId,
					kind: classifyGooseToolKind(toolName, toolArgs),
					title: toolName,
					status: 'running',
					input: toolArgs ?? toolValue?.arguments,
					locations: extractToolLocations(toolArgs),
				});
				continue;
			}

			if (blockType === 'toolResponse') {
				const callId = asString(block.id) ?? `goose-tool-${crypto.randomUUID()}`;
				const toolResult = asRecord(block.toolResult);
				const statusStr = asString(toolResult?.status)?.toLowerCase();
				const isFailed = statusStr === 'error' || statusStr === 'failed';
				const output = isFailed
					? (toolResult?.error ?? extractToolOutput(toolResult?.value))
					: extractToolOutput(toolResult?.value);
				this.eventEmitter.fire({
					type: 'tool.completed',
					harnessId: this.id,
					sessionId,
					turnId,
					toolCallId: callId,
					status: isFailed ? 'failed' : 'completed',
					output,
				});
			}
		}
	}

	/** Extracts token and cost telemetry from a terminal Goose `complete`/`result` frame when present. */
	private emitUsageIfPresent(
		frame: Record<string, unknown>,
		sessionId: string,
		turnId: string
	): void {
		const usage = asRecord(frame.usage) ?? asRecord(frame.metadata);
		const totalTokens = asNumber(frame.total_tokens) ?? asNumber(usage?.total_tokens);
		const rawInputTokens = asNumber(usage?.input_tokens) ?? asNumber(usage?.inputTokens);
		const outputTokens = asNumber(usage?.output_tokens) ?? asNumber(usage?.outputTokens);
		const hasAnthropicCacheField =
			usage?.cache_read_input_tokens !== undefined ||
			usage?.cache_creation_input_tokens !== undefined;
		const cachedInputTokens =
			asNumber(usage?.cache_read_input_tokens) ??
			asNumber(usage?.cached_input_tokens) ??
			asNumber(usage?.cachedInputTokens) ??
			0;
		const cacheCreationTokens = asNumber(usage?.cache_creation_input_tokens) ?? 0;
		const costUsd = asNumber(frame.cost_usd) ?? asNumber(frame.total_cost_usd) ?? asNumber(usage?.cost_usd);

		if (
			totalTokens === undefined &&
			rawInputTokens === undefined &&
			outputTokens === undefined &&
			costUsd === undefined
		) {
			return;
		}

		let normalizedInputTokens = rawInputTokens ?? 0;
		if (cachedInputTokens > 0 || cacheCreationTokens > 0) {
			let isDisjoint = hasAnthropicCacheField || cachedInputTokens > normalizedInputTokens;
			if (!isDisjoint && totalTokens !== undefined && totalTokens > 0) {
				const out = outputTokens ?? 0;
				const inclusiveError = Math.abs(normalizedInputTokens + out - totalTokens);
				const disjointError = Math.abs(
					normalizedInputTokens + cachedInputTokens + cacheCreationTokens + out - totalTokens
				);
				if (disjointError < inclusiveError) {
					isDisjoint = true;
				}
			}
			if (isDisjoint) {
				normalizedInputTokens += cachedInputTokens + cacheCreationTokens;
			}
		}

		this.eventEmitter.fire({
			type: 'usage.updated',
			harnessId: this.id,
			sessionId,
			turnId,
			usage: {
				turnUsage: {
					inputTokens: normalizedInputTokens,
					cachedInputTokens,
					outputTokens: outputTokens ?? (rawInputTokens === undefined ? (totalTokens ?? 0) : 0),
					...(costUsd !== undefined ? { costUsd } : {}),
				},
				...(costUsd !== undefined ? { costUsd } : {}),
			},
		});
	}

	/** Emits `harness.auth_required` directing the user to run `goose configure`. */
	private emitAuthRequired(message: string): void {
		const loginCmd = this.config.loginCommand ?? this.config.command;
		const loginArgs = this.config.loginArgs ?? ['configure'];
		const terminalLoginCommand = [loginCmd, ...loginArgs].join(' ').trim();
		this.eventEmitter.fire({
			type: 'harness.auth_required',
			harnessId: this.id,
			authMethods: [
				{
					id: 'goose-configure',
					name: 'Configure Goose Provider',
					description: 'Run goose configure to select an LLM provider and API key.',
					terminalCommand: loginCmd,
					terminalArgs: loginArgs,
				},
			],
			terminalLoginCommand,
			message,
		});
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
