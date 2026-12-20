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
	type HarnessSlashCommand,
	type IHarnessAdapter,
	type NormalizedHarnessEvent,
	type NormalizedTurnInput,
	type ResolvedHarnessConfig,
	type UserQuestionResolution,
} from '../harnessTypes';
import { translateToXmlEnvelope } from '../promptContextTranslator';

/** Canonical Claude Code permission modes exposed in the Mode dropdown. */
const CLAUDE_PERMISSION_MODES: readonly HarnessOptionChoice[] = [
	{ id: 'default', label: 'Default', description: 'Prompt before running commands or edits.' },
	{ id: 'acceptEdits', label: 'Accept Edits', description: 'Auto-approve workspace file edits.' },
	{ id: 'plan', label: 'Plan', description: 'Read-only planning without mutating files.' },
	{ id: 'auto', label: 'Auto', description: 'Autonomous execution with safety checks.' },
	{ id: 'dontAsk', label: "Don't Ask", description: 'Deny tools not explicitly pre-allowed.' },
];

/** Canonical Claude Code model aliases exposed when dynamic model discovery is unavailable. */
const CLAUDE_DEFAULT_MODELS: readonly HarnessOptionChoice[] = [
	{ id: 'sonnet', label: 'Claude Sonnet (Default)' },
	{ id: 'opus', label: 'Claude Opus' },
	{ id: 'haiku', label: 'Claude Haiku' },
];

/**
 * Native Anthropic Claude Code bidirectional `stream-json` + control-protocol adapter.
 * Spawns `claude -p --input-format stream-json --output-format stream-json --verbose
 * --include-partial-messages --permission-prompt-tool stdio`, supporting streaming
 * text/thinking deltas, `can_use_tool` interactive approvals with tool-input editing,
 * runtime `set_model` / `set_permission_mode` / `interrupt`, USD cost accounting,
 * and `--resume` / `--fork-session`.
 */
export class ClaudeStreamJsonAdapter implements IHarnessAdapter {
	public readonly id: HarnessId;
	public readonly displayName: string;
	public readonly protocol: HarnessProtocol = 'claude-stream-json';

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
		models: CLAUDE_DEFAULT_MODELS,
		modes: CLAUDE_PERMISSION_MODES,
		currentModeId: 'default',
	};
	private readonly pendingControlRequests = new Set<string>();
	private readonly pendingOutboundControlRequests = new Map<
		string,
		{ resolve: () => void; reject: (error: Error) => void; timer: NodeJS.Timeout }
	>();

	/** Creates a native Claude Code `stream-json` adapter for the given resolved config. */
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

	/** Detects whether the `claude` CLI binary is installed without invoking an LLM. */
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

	/** Stores connection context and returns Claude Code's native capability set. */
	public async connect(options: HarnessConnectOptions): Promise<HarnessCapabilities> {
		this.cwd = options.cwd;
		this.env = { ...this.config.env, ...options.env };

		return createDefaultHarnessCapabilities({
			streamingText: true,
			streamingThoughts: true,
			interactiveApprovals: true,
			canModifyToolInputOnApproval: true,
			midTurnCancel: true,
			sessionResume: true,
			sessionFork: true,
			dynamicModels: true,
			liveModelSwitch: true,
			dynamicModes: true,
			dynamicSlashCommands: true,
			imageInput: true,
			multiRootDirs: true,
			mcpServerInjection: true,
			contextWindowUsage: true,
			costReportingUsd: true,
		});
	}

	/** Spawns a persistent `claude` stream-json process for a fresh session. */
	public async startSession(config: HarnessSessionConfig): Promise<HarnessSessionInfo> {
		this.cwd = config.cwd;
		await this.spawnProcess(config);
		return this.sessionInfo;
	}

	/** Resumes a persisted Claude Code session using `--resume <sessionId>`. */
	public async resumeSession(
		sessionId: string,
		config: HarnessSessionConfig
	): Promise<HarnessSessionInfo> {
		this.cwd = config.cwd;
		await this.spawnProcess(config, sessionId, false);
		return this.sessionInfo;
	}

	/** Forks an existing Claude Code session using `--resume <sessionId> --fork-session`. */
	public async forkSession(sessionId: string): Promise<HarnessSessionInfo> {
		await this.spawnProcess({ cwd: this.cwd }, sessionId, true);
		return this.sessionInfo;
	}

	/** Sends a `set_model` or `set_permission_mode` control request to the running process. */
	public async setSessionOption(
		_sessionId: string,
		key: 'model' | 'mode' | 'effort' | string,
		value: string | boolean
	): Promise<void> {
		if (typeof value !== 'string') {
			return;
		}
		if (key === 'model') {
			const requestId = `ctrl-${crypto.randomUUID()}`;
			this.sessionInfo = { ...this.sessionInfo, currentModelId: value };
			await this.sendOutboundControlRequest(requestId, {
				subtype: 'set_model',
				model: value,
			});
			this.emitSessionReady();
		} else if (key === 'mode') {
			this.sessionInfo = { ...this.sessionInfo, currentModeId: value };
			this.writeJsonLine({
				type: 'control_request',
				request_id: `ctrl-${crypto.randomUUID()}`,
				request: { subtype: 'set_permission_mode', mode: value },
			});
			this.emitSessionReady();
		}
	}

	/** Sends a normalized user prompt frame over `stdin` and returns the assigned turn ID. */
	public async sendTurn(
		sessionId: string,
		input: NormalizedTurnInput
	): Promise<{ turnId: string }> {
		if (!this.child || this.child.killed) {
			await this.spawnProcess({ cwd: this.cwd }, sessionId || undefined, false);
		}
		const turnId = `claude-turn-${crypto.randomUUID()}`;
		this.activeTurnId = turnId;
		const textPayload = await translateToXmlEnvelope(input);

		this.eventEmitter.fire({
			type: 'turn.started',
			harnessId: this.id,
			sessionId: this.sessionInfo.sessionId || sessionId,
			turnId,
		});

		const contentBlocks: Array<{ type: 'text'; text: string }> = input.historyTransfer
			? [
					{ type: 'text', text: input.historyTransfer.xmlEnvelope },
					{ type: 'text', text: textPayload },
				]
			: [{ type: 'text', text: textPayload }];

		this.writeJsonLine({
			type: 'user',
			message: {
				role: 'user',
				content: contentBlocks,
			},
		});

		return { turnId };
	}

	/** Interrupts an in-flight Claude Code turn via `{"type":"interrupt"}`. */
	public async cancelTurn(_sessionId: string, _turnId?: string): Promise<void> {
		this.writeJsonLine({ type: 'interrupt' });
	}

	/** Replies to a pending `can_use_tool` `control_request` via `control_response`. */
	public async resolveInteraction(
		requestId: string,
		resolution: ApprovalResolution | UserQuestionResolution
	): Promise<void> {
		if (!this.pendingControlRequests.has(requestId)) {
			return;
		}
		this.pendingControlRequests.delete(requestId);

		if (resolution.kind !== 'approval') {
			return;
		}

		const allow =
			resolution.decision === 'allow_once' || resolution.decision === 'allow_session';
		if (resolution.decision === 'cancel_turn') {
			this.writeJsonLine({ type: 'interrupt' });
		}

		this.writeJsonLine({
			type: 'control_response',
			response: {
				subtype: 'success',
				request_id: requestId,
				response: allow
					? {
							behavior: 'allow',
							...(resolution.updatedInput
								? { updatedInput: resolution.updatedInput }
								: {}),
						}
					: {
							behavior: 'deny',
							message: resolution.feedback ?? 'User denied tool execution.',
						},
			},
		});
	}

	/** Closes `stdin` and terminates the Claude Code child process cleanly. */
	public async dispose(): Promise<void> {
		this.pendingControlRequests.clear();
		for (const pending of this.pendingOutboundControlRequests.values()) {
			clearTimeout(pending.timer);
			pending.resolve();
		}
		this.pendingOutboundControlRequests.clear();
		await this.killChild();
		this.eventEmitter.dispose();
	}

	/**
	 * Sends an outbound `control_request` (e.g. `set_model`) and waits up to 3 seconds for a
	 * `control_response` so CLI rejections can trigger a clean respawn fallback.
	 */
	private sendOutboundControlRequest(
		requestId: string,
		request: Record<string, unknown>
	): Promise<void> {
		if (!this.child || this.child.killed || !this.child.stdin || this.child.stdin.destroyed) {
			return Promise.resolve();
		}
		return new Promise<void>((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pendingOutboundControlRequests.delete(requestId);
				resolve();
			}, 3_000);
			this.pendingOutboundControlRequests.set(requestId, { resolve, reject, timer });
			this.writeJsonLine({
				type: 'control_request',
				request_id: requestId,
				request,
			});
		});
	}

	/** Spawns the `claude` CLI process with stream-json flags and attaches line listeners. */
	private async spawnProcess(
		config: HarnessSessionConfig,
		resumeSessionId?: string,
		fork = false
	): Promise<void> {
		await this.killChild();

		const baseArgs =
			this.config.args.length > 0
				? [...this.config.args]
				: [
						'-p',
						'--input-format',
						'stream-json',
						'--output-format',
						'stream-json',
						'--verbose',
						'--include-partial-messages',
						'--permission-prompt-tool',
						'stdio',
					];

		const model = config.modelId ?? this.config.defaults.model;
		const mode = config.modeId ?? this.config.defaults.mode;
		if (model && !baseArgs.includes('--model')) {
			baseArgs.push('--model', model);
		}
		if (mode && !baseArgs.includes('--permission-mode')) {
			baseArgs.push('--permission-mode', mode);
		}
		if (resumeSessionId) {
			baseArgs.push('--resume', resumeSessionId);
			if (fork) {
				baseArgs.push('--fork-session');
			}
		}
		for (const dir of config.additionalDirectories ?? []) {
			baseArgs.push('--add-dir', dir);
		}

		const lookupEnv: NodeJS.ProcessEnv = { ...process.env, ...this.env };
		const resolved = await resolveExecutable(this.config.command, lookupEnv);
		if (!resolved) {
			throw new Error(`Executable "${this.config.command}" not found on PATH.`);
		}
		const spawnSpec = buildSpawnSpec(resolved, baseArgs);
		const child = spawn(spawnSpec.command, spawnSpec.args, {
			cwd: this.cwd,
			env: buildSpawnEnv(spawnSpec, this.env),
			stdio: ['pipe', 'pipe', 'pipe'],
			shell: false,
			windowsHide: true,
		});
		this.child = child;
		this.stdoutBuffer = '';

		const provisionalSessionId = resumeSessionId ?? `claude-${crypto.randomUUID()}`;
		this.sessionInfo = {
			...this.sessionInfo,
			sessionId: provisionalSessionId,
			...(model ? { currentModelId: model } : {}),
			...(mode ? { currentModeId: mode } : {}),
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

		child.on('error', (error) => {
			this.diagnostics.error(this.id, 'Claude Code process error', error);
			this.eventEmitter.fire({
				type: 'harness.error',
				harnessId: this.id,
				sessionId: this.sessionInfo.sessionId,
				message: error.message,
				fatal: true,
			});
		});

		child.on('exit', (code, signal) => {
			this.diagnostics.info(this.id, 'Claude Code process exited', { code, signal });
			if (this.activeTurnId) {
				const turnId = this.activeTurnId;
				this.activeTurnId = undefined;
				this.eventEmitter.fire({
					type: 'turn.completed',
					harnessId: this.id,
					sessionId: this.sessionInfo.sessionId,
					turnId,
					status: code === 0 ? 'success' : 'error',
					error: code !== 0 ? `Claude process exited with code ${String(code)}` : undefined,
				});
			}
		});

		this.emitSessionReady();
	}

	/** Parses a single NDJSON frame from Claude Code's stdout and emits normalized events. */
	private handleStdoutLine(line: string): void {
		let frame: Record<string, unknown>;
		try {
			frame = JSON.parse(line) as Record<string, unknown>;
		} catch {
			this.diagnostics.debug(this.id, `Ignored non-JSON stdout line: ${line.slice(0, 120)}`);
			return;
		}

		const type = typeof frame.type === 'string' ? frame.type : '';
		logger.debug(LOG_SCOPES.HARNESS, `[${this.id}] Wire <- ${type || 'frame'}`, () =>
			redactPayload(frame)
		);
		const sessionId =
			(typeof frame.session_id === 'string' && frame.session_id) ||
			this.sessionInfo.sessionId;
		const turnId = this.activeTurnId ?? 'claude-turn';

		if (type === 'system' && frame.subtype === 'init') {
			const slashCommands: HarnessSlashCommand[] = Array.isArray(frame.slash_commands)
				? frame.slash_commands
						.filter((cmd): cmd is string => typeof cmd === 'string')
						.map((name) => ({ name, description: '' }))
				: [];
			const currentModelId =
				typeof frame.model === 'string' ? frame.model : this.sessionInfo.currentModelId;
			const currentModeId =
				typeof frame.permissionMode === 'string'
					? frame.permissionMode
					: this.sessionInfo.currentModeId;

			const models = [...(this.sessionInfo.models ?? CLAUDE_DEFAULT_MODELS)];
			if (currentModelId && !models.some((m) => m.id === currentModelId)) {
				models.unshift({ id: currentModelId, label: currentModelId });
			}

			this.sessionInfo = {
				...this.sessionInfo,
				sessionId,
				models,
				currentModelId,
				currentModeId,
				slashCommands,
			};
			this.emitSessionReady();
			return;
		}

		if (type === 'stream_event') {
			const evt = frame.event as Record<string, unknown> | undefined;
			if (evt?.type === 'content_block_delta') {
				const deltaObj = evt.delta as Record<string, unknown> | undefined;
				if (deltaObj?.type === 'text_delta' && typeof deltaObj.text === 'string') {
					this.eventEmitter.fire({
						type: 'assistant.text.delta',
						harnessId: this.id,
						sessionId,
						turnId,
						delta: deltaObj.text,
					});
				} else if (
					deltaObj?.type === 'thinking_delta' &&
					typeof deltaObj.thinking === 'string'
				) {
					this.eventEmitter.fire({
						type: 'assistant.thought.delta',
						harnessId: this.id,
						sessionId,
						turnId,
						delta: deltaObj.thinking,
					});
				}
			}
			return;
		}

		if (type === 'assistant') {
			const msg = frame.message as Record<string, unknown> | undefined;
			const content = Array.isArray(msg?.content)
				? (msg.content as Array<Record<string, unknown>>)
				: [];
			for (const block of content) {
				if (block.type === 'tool_use' && typeof block.id === 'string') {
					const toolName = typeof block.name === 'string' ? block.name : 'tool';
					this.eventEmitter.fire({
						type: 'tool.started',
						harnessId: this.id,
						sessionId,
						turnId,
						toolCallId: block.id,
						kind: this.classifyToolName(toolName),
						title: toolName,
						status: 'running',
						input: block.input,
					});
				}
			}
			return;
		}

		if (type === 'control_response') {
			const response = frame.response as Record<string, unknown> | undefined;
			const reqId =
				(typeof response?.request_id === 'string' && response.request_id) ||
				(typeof frame.request_id === 'string' && frame.request_id) ||
				'';
			const pending = reqId ? this.pendingOutboundControlRequests.get(reqId) : undefined;
			if (pending) {
				clearTimeout(pending.timer);
				this.pendingOutboundControlRequests.delete(reqId);
				if (response?.subtype === 'error') {
					const errMsg =
						typeof response.error === 'string'
							? response.error
							: 'Claude CLI rejected control_request.';
					pending.reject(new Error(errMsg));
				} else {
					pending.resolve();
				}
			}
			return;
		}

		if (type === 'user') {
			const msg = frame.message as Record<string, unknown> | undefined;
			const content = Array.isArray(msg?.content)
				? (msg.content as Array<Record<string, unknown>>)
				: [];
			for (const block of content) {
				if (block.type === 'tool_result' && typeof block.tool_use_id === 'string') {
					const isError = block.is_error === true;
					this.eventEmitter.fire({
						type: 'tool.completed',
						harnessId: this.id,
						sessionId,
						turnId,
						toolCallId: block.tool_use_id,
						status: isError ? 'failed' : 'completed',
						output: block.content,
					});
				}
			}
			return;
		}

		if (type === 'control_request') {
			const requestId =
				typeof frame.request_id === 'string'
					? frame.request_id
					: `claude-req-${crypto.randomUUID()}`;
			const req = frame.request as Record<string, unknown> | undefined;
			if (req?.subtype === 'can_use_tool') {
				this.pendingControlRequests.add(requestId);
				const toolName = typeof req.tool_name === 'string' ? req.tool_name : 'Tool';
				this.eventEmitter.fire({
					type: 'interaction.approval_requested',
					harnessId: this.id,
					sessionId,
					turnId,
					requestId,
					kind: this.classifyApprovalKind(toolName),
					title: `Allow ${toolName}?`,
					details:
						req.input !== undefined ? JSON.stringify(req.input, null, 2) : undefined,
					options: [
						{ optionId: 'allow', decision: 'allow_once', label: 'Allow Once' },
						{ optionId: 'deny', decision: 'deny', label: 'Deny' },
						{ optionId: 'cancel', decision: 'cancel_turn', label: 'Cancel Turn' },
					],
					canModifyInput: true,
				});
			}
			return;
		}

		if (type === 'result') {
			const usage = frame.usage as Record<string, unknown> | undefined;
			const costUsd =
				typeof frame.total_cost_usd === 'number' ? frame.total_cost_usd : undefined;
			if (usage || costUsd !== undefined) {
				const uncachedInput = Number(usage?.input_tokens ?? 0);
				const cachedInputTokens = Number(usage?.cache_read_input_tokens ?? 0);
				const cacheCreationTokens = Number(usage?.cache_creation_input_tokens ?? 0);
				this.eventEmitter.fire({
					type: 'usage.updated',
					harnessId: this.id,
					sessionId,
					turnId,
					usage: {
						turnUsage: {
							inputTokens: uncachedInput + cachedInputTokens + cacheCreationTokens,
							cachedInputTokens,
							outputTokens: Number(usage?.output_tokens ?? 0),
							costUsd,
						},
						costUsd,
					},
				});
			}

			const subtype = typeof frame.subtype === 'string' ? frame.subtype : 'success';
			const isError = frame.is_error === true || subtype.startsWith('error');
			const errorText = isError
				? typeof frame.result === 'string'
					? frame.result
					: `Claude turn failed (${subtype})`
				: undefined;

			this.activeTurnId = undefined;
			this.eventEmitter.fire({
				type: 'turn.completed',
				harnessId: this.id,
				sessionId,
				turnId,
				status: isError ? 'error' : 'success',
				finalText: !isError && typeof frame.result === 'string' ? frame.result : undefined,
				error: errorText,
			});
		}
	}

	/** Maps a Claude Code tool name to a normalized {@link ToolCallKind}. */
	private classifyToolName(
		toolName: string
	): 'read' | 'edit' | 'command' | 'search' | 'mcp' | 'subagent' | 'other' {
		const lower = toolName.toLowerCase();
		if (lower === 'bash' || lower.includes('shell')) {
			return 'command';
		}
		if (lower.includes('edit') || lower.includes('write')) {
			return 'edit';
		}
		if (lower.includes('read') || lower.includes('view')) {
			return 'read';
		}
		if (lower.includes('grep') || lower.includes('glob') || lower.includes('search')) {
			return 'search';
		}
		if (lower.startsWith('mcp__')) {
			return 'mcp';
		}
		return 'other';
	}

	/** Maps a Claude Code tool name to an approval prompt category. */
	private classifyApprovalKind(toolName: string): 'command' | 'fileChange' | 'mcp' | 'other' {
		const lower = toolName.toLowerCase();
		if (lower === 'bash' || lower.includes('shell')) {
			return 'command';
		}
		if (lower.includes('edit') || lower.includes('write')) {
			return 'fileChange';
		}
		if (lower.startsWith('mcp__')) {
			return 'mcp';
		}
		return 'other';
	}

	/** Writes a single NDJSON object to the child process stdin. */
	private writeJsonLine(payload: Record<string, unknown>): void {
		if (!this.child?.stdin || this.child.stdin.destroyed) {
			return;
		}
		logger.debug(
			LOG_SCOPES.HARNESS,
			() => `[${this.id}] Wire -> ${typeof payload.type === 'string' ? payload.type : 'frame'}`,
			() => redactPayload(payload)
		);
		this.child.stdin.write(`${JSON.stringify(payload)}\n`);
	}

	/** Emits `session.ready` with the latest {@link HarnessSessionInfo}. */
	private emitSessionReady(): void {
		this.eventEmitter.fire({
			type: 'session.ready',
			harnessId: this.id,
			session: this.sessionInfo,
		});
	}

	/** Terminates any running Claude Code child process safely. */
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
