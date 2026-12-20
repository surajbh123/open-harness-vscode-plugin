import * as crypto from 'crypto';
import * as vscode from 'vscode';
import { HARNESS_CONFIG } from '../../constants';
import { buildSpawnSpec, probeCommandVersion, resolveExecutable } from '../executableResolver';
import type { HarnessDiagnosticsChannel } from '../harnessDiagnosticsChannel';
import {
	createDefaultHarnessCapabilities,
	type AgentQuestionItem,
	type ApprovalPromptOption,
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
import {
	JsonRpcStdioTransport,
	type JsonRpcIncomingRequest,
	type JsonRpcNotification,
} from '../jsonRpcStdioTransport';
import {
	extractLocalImageReferences,
	translateToXmlEnvelope,
} from '../promptContextTranslator';

/** Pending server-initiated JSON-RPC request awaiting user approval or answer. */
interface PendingCodexInteraction {
	kind: 'approval' | 'question';
	resolve: (result: unknown) => void;
	reject: (error: Error) => void;
}

/** Canonical Codex approval policy modes exposed in the Mode dropdown. */
const CODEX_MODES: readonly HarnessOptionChoice[] = [
	{
		id: 'on-request',
		label: 'Default (Ask)',
		description: 'Ask before running commands or modifying files outside workspace.',
	},
	{
		id: 'untrusted',
		label: 'Strict (Untrusted)',
		description: 'Require approval for every command and file change.',
	},
	{
		id: 'on-failure',
		label: 'On Failure',
		description: 'Run inside sandbox and ask only if a command fails.',
	},
	{
		id: 'never',
		label: 'Auto (Never Ask)',
		description: 'Execute workspace-write actions without interactive prompts.',
	},
];

/** Canonical Codex reasoning effort tiers exposed in the Effort dropdown. */
const CODEX_EFFORTS: readonly HarnessOptionChoice[] = [
	{ id: 'low', label: 'Low' },
	{ id: 'medium', label: 'Medium' },
	{ id: 'high', label: 'High' },
	{ id: 'xhigh', label: 'Extra High' },
];

/**
 * Native OpenAI Codex `app-server` JSON-RPC 2.0 adapter (`codex app-server`).
 * Supports `initialize`/`initialized`, `model/list`, `thread/start`, `thread/resume`,
 * `thread/fork`, `thread/rollback` (with `thread/revert` fallback), `turn/start`,
 * `turn/steer`, `turn/interrupt`, granular item streaming, token usage updates,
 * and interactive command/file approval + user-input requests.
 */
export class CodexAppServerAdapter implements IHarnessAdapter {
	public readonly id: HarnessId;
	public readonly displayName: string;
	public readonly protocol: HarnessProtocol = 'codex-app-server';

	private readonly config: ResolvedHarnessConfig;
	private readonly diagnostics: HarnessDiagnosticsChannel;
	private readonly eventEmitter = new vscode.EventEmitter<NormalizedHarnessEvent>();

	private transport: JsonRpcStdioTransport | undefined;
	private disposed = false;
	private sessionInfo: HarnessSessionInfo = {
		sessionId: '',
		modes: CODEX_MODES,
		currentModeId: 'on-request',
		effortLevels: CODEX_EFFORTS,
		currentEffortId: 'medium',
	};
	private activeTurnId: string | undefined;
	private activeCwd: string = process.cwd();
	private readonly pendingInteractions = new Map<string, PendingCodexInteraction>();

	/** Creates a native Codex `app-server` adapter for the given resolved config. */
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

	/** Detects whether the `codex` CLI binary is installed without invoking an LLM. */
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

	/** Spawns `codex app-server`, performs JSON-RPC `initialize`, and queries `model/list`. */
	public async connect(options: HarnessConnectOptions): Promise<HarnessCapabilities> {
		this.activeCwd = options.cwd;
		const mergedEnv: NodeJS.ProcessEnv = {
			...process.env,
			...this.config.env,
			...options.env,
		};
		const resolved = await resolveExecutable(this.config.command, mergedEnv);
		if (!resolved) {
			throw new Error(`Executable "${this.config.command}" not found on PATH.`);
		}
		const args = this.config.args.length > 0 ? this.config.args : ['app-server'];
		const spawnSpec = buildSpawnSpec(resolved, args);
		const timeoutMs =
			options.connectTimeoutMs ??
			this.config.connectTimeoutMs ??
			HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS;

		const transport = new JsonRpcStdioTransport({
			harnessId: this.id,
			spawnSpec,
			cwd: options.cwd,
			env: mergedEnv,
			diagnostics: this.diagnostics,
			defaultTimeoutMs: timeoutMs,
		});
		transport.onNotification((notification) => this.handleNotification(notification));
		transport.setRequestHandler((request) => this.handleServerRequest(request));
		transport.onExit((code, signal) => {
			this.handleProcessExit(code, signal);
		});
		this.transport = transport;

		await transport.sendRequest(
			'initialize',
			{
				clientInfo: {
					name: 'zolari',
					version: '0.1.0',
				},
			},
			timeoutMs
		);
		transport.sendNotification('initialized', {});

		await this.refreshModels(timeoutMs);

		return createDefaultHarnessCapabilities({
			streamingText: true,
			streamingThoughts: true,
			structuredPlans: true,
			fileDiffs: true,
			interactiveApprovals: true,
			askUserQuestions: true,
			midTurnSteer: true,
			midTurnCancel: true,
			sessionResume: true,
			sessionFork: true,
			sessionRollback: true,
			dynamicModels: true,
			liveModelSwitch: true,
			dynamicModes: true,
			dynamicEffortLevels: true,
			imageInput: true,
			contextWindowUsage: true,
		});
	}

	/** Starts a new Codex thread via `thread/start`. */
	public async startSession(config: HarnessSessionConfig): Promise<HarnessSessionInfo> {
		const transport = this.requireTransport();
		this.activeCwd = config.cwd;

		const approvalPolicy = config.modeId ?? this.config.defaults.mode ?? 'on-request';
		const model = config.modelId ?? this.config.defaults.model ?? this.sessionInfo.currentModelId;
		const effort =
			config.effortId ?? this.config.defaults.effort ?? this.sessionInfo.currentEffortId;

		const result = (await transport.sendRequest('thread/start', {
			cwd: config.cwd,
			approvalPolicy,
			sandbox: 'workspace-write',
			...(model ? { model } : {}),
			...(effort ? { reasoningEffort: effort } : {}),
		})) as Record<string, unknown> | undefined;

		const threadId = this.extractThreadId(result);
		this.sessionInfo = {
			...this.sessionInfo,
			sessionId: threadId,
			currentModeId: approvalPolicy,
			...(model ? { currentModelId: model } : {}),
			...(effort ? { currentEffortId: effort } : {}),
		};
		this.emitSessionReady();
		return this.sessionInfo;
	}

	/** Reattaches to an existing Codex thread via `thread/resume`. */
	public async resumeSession(
		sessionId: string,
		config: HarnessSessionConfig
	): Promise<HarnessSessionInfo> {
		const transport = this.requireTransport();
		this.activeCwd = config.cwd;
		const result = (await transport.sendRequest('thread/resume', {
			threadId: sessionId,
			cwd: config.cwd,
		})) as Record<string, unknown> | undefined;

		const resolvedId = this.extractThreadId(result);
		if (resolvedId && resolvedId !== sessionId) {
			throw new Error(
				`Codex thread/resume returned unexpected threadId "${resolvedId}" (expected "${sessionId}").`
			);
		}
		this.sessionInfo = {
			...this.sessionInfo,
			sessionId: resolvedId || sessionId,
			...(config.modelId ? { currentModelId: config.modelId } : {}),
			...(config.modeId ? { currentModeId: config.modeId } : {}),
			...(config.effortId ? { currentEffortId: config.effortId } : {}),
		};
		this.emitSessionReady();
		return this.sessionInfo;
	}

	/** Forks an existing Codex thread into a new branch via `thread/fork`. */
	public async forkSession(sessionId: string): Promise<HarnessSessionInfo> {
		const transport = this.requireTransport();
		const result = (await transport.sendRequest('thread/fork', {
			threadId: sessionId,
		})) as Record<string, unknown> | undefined;

		const forkedId = this.extractThreadId(result);
		this.sessionInfo = {
			...this.sessionInfo,
			sessionId: forkedId,
		};
		this.emitSessionReady();
		return this.sessionInfo;
	}

	/** Rewinds a Codex thread before a given turn via `thread/rollback` (falling back to `thread/revert`). */
	public async rollbackSession(sessionId: string, beforeTurnId: string): Promise<void> {
		const transport = this.requireTransport();
		try {
			await transport.sendRequest('thread/rollback', {
				threadId: sessionId,
				beforeTurnId,
			});
		} catch {
			await transport.sendRequest('thread/revert', {
				threadId: sessionId,
				beforeTurnId,
			});
		}
	}

	/** Updates selected model, approval policy mode, or reasoning effort for subsequent turns. */
	public async setSessionOption(
		_sessionId: string,
		key: 'model' | 'mode' | 'effort' | string,
		value: string | boolean
	): Promise<void> {
		if (typeof value !== 'string') {
			return;
		}
		if (key === 'model') {
			this.sessionInfo = { ...this.sessionInfo, currentModelId: value };
		} else if (key === 'mode') {
			this.sessionInfo = { ...this.sessionInfo, currentModeId: value };
		} else if (key === 'effort') {
			this.sessionInfo = { ...this.sessionInfo, currentEffortId: value };
		}
		this.emitSessionReady();
	}

	/** Starts a new Codex turn via `turn/start` with XML-wrapped workspace context. */
	public async sendTurn(
		sessionId: string,
		input: NormalizedTurnInput
	): Promise<{ turnId: string }> {
		const transport = this.requireTransport();
		const currentTurnXml = await translateToXmlEnvelope(input);
		const textPayload = input.historyTransfer
			? `${input.historyTransfer.xmlEnvelope}\n\n${currentTurnXml}`
			: currentTurnXml;

		const localImages = extractLocalImageReferences(input.attachedContext);
		const turnInputs: Array<
			{ type: 'text'; text: string } | { type: 'localImage'; path: string }
		> = [
			{ type: 'text', text: textPayload },
			...localImages.map((img) => ({ type: 'localImage' as const, path: img.path })),
		];

		const result = (await transport.sendRequest(
			'turn/start',
			{
				threadId: sessionId,
				input: turnInputs,
				...(this.sessionInfo.currentModelId
					? { model: this.sessionInfo.currentModelId }
					: {}),
				...(this.sessionInfo.currentEffortId
					? { reasoningEffort: this.sessionInfo.currentEffortId }
					: {}),
				...(this.sessionInfo.currentModeId
					? { approvalPolicy: this.sessionInfo.currentModeId }
					: {}),
			},
			0
		)) as Record<string, unknown> | undefined;

		const turnObj = result?.turn as Record<string, unknown> | undefined;
		const turnId =
			(typeof result?.turnId === 'string' && result.turnId) ||
			(typeof turnObj?.id === 'string' && turnObj.id) ||
			`codex-turn-${crypto.randomUUID()}`;

		this.activeTurnId = turnId;
		this.eventEmitter.fire({
			type: 'turn.started',
			harnessId: this.id,
			sessionId,
			turnId,
		});
		return { turnId };
	}

	/** Injects mid-turn steering instructions into a running Codex turn via `turn/steer`. */
	public async steerTurn(sessionId: string, turnId: string, text: string): Promise<void> {
		const transport = this.requireTransport();
		await transport.sendRequest('turn/steer', {
			threadId: sessionId,
			expectedTurnId: turnId,
			input: [{ type: 'text', text }],
		});
	}

	/** Interrupts an in-flight Codex turn via `turn/interrupt`. */
	public async cancelTurn(sessionId: string, turnId?: string): Promise<void> {
		const transport = this.requireTransport();
		const targetTurnId = turnId ?? this.activeTurnId;
		await transport.sendRequest('turn/interrupt', {
			threadId: sessionId,
			...(targetTurnId ? { turnId: targetTurnId } : {}),
		});
	}

	/** Sends a JSON-RPC response to a pending Codex approval or user-input server request. */
	public async resolveInteraction(
		requestId: string,
		resolution: ApprovalResolution | UserQuestionResolution
	): Promise<void> {
		const pending = this.pendingInteractions.get(requestId);
		if (!pending) {
			return;
		}
		this.pendingInteractions.delete(requestId);

		if (pending.kind === 'approval' && resolution.kind === 'approval') {
			const decisionMap: Record<ApprovalResolution['decision'], string> = {
				allow_once: 'accept',
				allow_session: 'acceptForSession',
				deny: 'decline',
				cancel_turn: 'cancel',
			};
			pending.resolve({
				decision: decisionMap[resolution.decision] ?? 'decline',
			});
			return;
		}

		if (pending.kind === 'question' && resolution.kind === 'question') {
			pending.resolve({
				answers: resolution.answers,
			});
		}
	}

	/** Terminates the `codex app-server` child process and cleans up subscriptions. */
	public async dispose(): Promise<void> {
		this.disposed = true;
		for (const [, pending] of this.pendingInteractions) {
			pending.reject(new Error(`Codex adapter "${this.id}" disposed.`));
		}
		this.pendingInteractions.clear();
		this.activeTurnId = undefined;
		if (this.transport) {
			const t = this.transport;
			this.transport = undefined;
			await t.dispose();
		}
		this.eventEmitter.dispose();
	}

	/** Queries `model/list` to dynamically populate Codex models and reasoning efforts. */
	private async refreshModels(timeoutMs: number): Promise<void> {
		if (!this.transport) {
			return;
		}
		try {
			const res = (await this.transport.sendRequest('model/list', {}, timeoutMs)) as
				| Record<string, unknown>
				| undefined;
			const rawList = (res?.models ?? res?.data ?? []) as Array<Record<string, unknown>>;
			const models: HarnessOptionChoice[] = [];
			for (const entry of rawList) {
				const id = typeof entry.id === 'string' ? entry.id : undefined;
				if (!id) {
					continue;
				}
				const rawMaxTokens =
					typeof entry.maxInputTokens === 'number'
						? entry.maxInputTokens
						: typeof entry.contextWindow === 'number'
							? entry.contextWindow
							: typeof entry.context_window === 'number'
								? entry.context_window
								: undefined;
				models.push({
					id,
					label: typeof entry.displayName === 'string' ? entry.displayName : id,
					description:
						typeof entry.description === 'string' ? entry.description : undefined,
					...(rawMaxTokens && rawMaxTokens > 0 ? { maxInputTokens: rawMaxTokens } : {}),
				});
			}
			if (models.length > 0) {
				this.sessionInfo = {
					...this.sessionInfo,
					models,
					currentModelId: this.sessionInfo.currentModelId ?? models[0].id,
				};
			}
		} catch (error) {
			this.diagnostics.warn(this.id, 'Codex model/list failed; continuing with defaults', error);
		}
	}

	/** Routes inbound Codex JSON-RPC notifications into normalized Zolari events. */
	private handleNotification(notification: JsonRpcNotification): void {
		const { method, params } = notification;
		const payload = (params ?? {}) as Record<string, unknown>;
		const sessionId = this.sessionInfo.sessionId;
		const turnId =
			(typeof payload.turnId === 'string' && payload.turnId) ||
			this.activeTurnId ||
			'codex-turn';

		if (method === 'item/agentMessage/delta') {
			const delta =
				typeof payload.delta === 'string'
					? payload.delta
					: typeof payload.text === 'string'
						? payload.text
						: '';
			if (delta) {
				this.eventEmitter.fire({
					type: 'assistant.text.delta',
					harnessId: this.id,
					sessionId,
					turnId,
					delta,
				});
			}
			return;
		}

		if (
			method === 'item/reasoning/delta' ||
			method === 'item/reasoning/summaryTextDelta' ||
			method === 'item/reasoning/textDelta'
		) {
			const delta =
				typeof payload.delta === 'string'
					? payload.delta
					: typeof payload.text === 'string'
						? payload.text
						: '';
			if (delta) {
				this.eventEmitter.fire({
					type: 'assistant.thought.delta',
					harnessId: this.id,
					sessionId,
					turnId,
					delta,
				});
			}
			return;
		}

		if (method === 'item/started') {
			const item = payload.item as Record<string, unknown> | undefined;
			if (item && typeof item.id === 'string' && typeof item.type === 'string') {
				if (
					item.type === 'commandExecution' ||
					item.type === 'fileChange' ||
					item.type === 'mcpToolCall' ||
					item.type === 'webSearch'
				) {
					this.eventEmitter.fire({
						type: 'tool.started',
						harnessId: this.id,
						sessionId,
						turnId,
						toolCallId: item.id,
						kind:
							item.type === 'commandExecution'
								? 'command'
								: item.type === 'fileChange'
									? 'edit'
									: item.type === 'mcpToolCall'
										? 'mcp'
										: 'search',
						title:
							(typeof item.command === 'string' && item.command) ||
							(typeof item.title === 'string' && item.title) ||
							item.type,
						status: 'running',
						input: item,
					});
				}
			}
			return;
		}

		if (method === 'item/completed') {
			const item = payload.item as Record<string, unknown> | undefined;
			if (item && typeof item.id === 'string' && typeof item.type === 'string') {
				if (
					item.type === 'commandExecution' ||
					item.type === 'fileChange' ||
					item.type === 'mcpToolCall' ||
					item.type === 'webSearch'
				) {
					this.eventEmitter.fire({
						type: 'tool.completed',
						harnessId: this.id,
						sessionId,
						turnId,
						toolCallId: item.id,
						status: item.status === 'failed' ? 'failed' : 'completed',
						output: item.output ?? item.result,
					});
				}
			}
			return;
		}

		if (method === 'thread/tokenUsage/updated') {
			const tokenUsage = payload.tokenUsage as Record<string, unknown> | undefined;
			const last = (tokenUsage?.last ?? tokenUsage) as Record<string, unknown> | undefined;
			if (last) {
				const inputTokens = Number(last.inputTokens ?? last.input_tokens ?? 0);
				const outputTokens = Number(last.outputTokens ?? last.output_tokens ?? 0);
				const totalTokens = Number(
					last.totalTokens ?? last.total_tokens ?? inputTokens + outputTokens
				);
				const modelContextWindow = Number(
					tokenUsage?.modelContextWindow ??
						tokenUsage?.model_context_window ??
						last.modelContextWindow ??
						last.contextWindow ??
						0
				);
				this.eventEmitter.fire({
					type: 'usage.updated',
					harnessId: this.id,
					sessionId,
					turnId,
					usage: {
						turnUsage: {
							inputTokens,
							cachedInputTokens: Number(
								last.cachedInputTokens ?? last.cached_input_tokens ?? 0
							),
							outputTokens,
							reasoningTokens:
								last.reasoningOutputTokens !== undefined
									? Number(last.reasoningOutputTokens)
									: undefined,
						},
						...(Number.isFinite(modelContextWindow) && modelContextWindow > 0
							? {
									contextWindow: {
										used: Math.min(modelContextWindow, Math.max(0, totalTokens)),
										size: modelContextWindow,
									},
								}
							: {}),
					},
				});
			}
			return;
		}

		if (method === 'turn/completed') {
			const turnObj = payload.turn as Record<string, unknown> | undefined;
			const rawStatus =
				(typeof payload.status === 'string' && payload.status) ||
				(typeof turnObj?.status === 'string' && turnObj.status) ||
				'completed';
			const status =
				rawStatus === 'cancelled' || rawStatus === 'interrupted'
					? 'cancelled'
					: rawStatus === 'failed' || rawStatus === 'error'
						? 'error'
						: 'success';
			const errorText =
				typeof payload.error === 'string'
					? payload.error
					: typeof turnObj?.error === 'string'
						? turnObj.error
						: undefined;

			this.activeTurnId = undefined;
			this.eventEmitter.fire({
				type: 'turn.completed',
				harnessId: this.id,
				sessionId,
				turnId,
				status,
				error: errorText,
			});
		}
	}

	/** Handles server-to-client approval and user-input JSON-RPC requests from Codex. */
	private handleServerRequest(request: JsonRpcIncomingRequest): Promise<unknown> {
		const { id, method, params } = request;
		const payload = (params ?? {}) as Record<string, unknown>;
		const requestId = `codex-req-${String(id)}`;
		const sessionId = this.sessionInfo.sessionId;
		const turnId = this.activeTurnId ?? 'codex-turn';

		if (
			method === 'item/commandExecution/requestApproval' ||
			method === 'item/fileChange/requestApproval'
		) {
			return new Promise<unknown>((resolve, reject) => {
				this.pendingInteractions.set(requestId, { kind: 'approval', resolve, reject });
				const isCommand = method === 'item/commandExecution/requestApproval';
				const options: ApprovalPromptOption[] = isCommand
					? [
							{ optionId: 'accept', decision: 'allow_once', label: 'Allow Once' },
							{
								optionId: 'acceptForSession',
								decision: 'allow_session',
								label: 'Allow for Session',
							},
							{ optionId: 'decline', decision: 'deny', label: 'Deny' },
							{ optionId: 'cancel', decision: 'cancel_turn', label: 'Cancel Turn' },
						]
					: [
							{ optionId: 'accept', decision: 'allow_once', label: 'Apply Change' },
							{ optionId: 'decline', decision: 'deny', label: 'Deny' },
						];

				this.eventEmitter.fire({
					type: 'interaction.approval_requested',
					harnessId: this.id,
					sessionId,
					turnId,
					requestId,
					kind: isCommand ? 'command' : 'fileChange',
					title:
						(typeof payload.command === 'string' && payload.command) ||
						(typeof payload.reason === 'string' && payload.reason) ||
						(isCommand ? 'Run command' : 'Apply file changes'),
					details:
						typeof payload.cwd === 'string'
							? `cwd: ${payload.cwd}`
							: `cwd: ${this.activeCwd}`,
					options,
					canModifyInput: false,
				});
			});
		}

		if (method === 'item/tool/requestUserInput') {
			return new Promise<unknown>((resolve, reject) => {
				this.pendingInteractions.set(requestId, { kind: 'question', resolve, reject });
				const rawQuestions = (payload.questions ?? []) as Array<Record<string, unknown>>;
				const questions: AgentQuestionItem[] = rawQuestions.map((q, idx) => ({
					id: typeof q.id === 'string' ? q.id : `q_${idx}`,
					question: typeof q.question === 'string' ? q.question : 'Agent question',
					options: Array.isArray(q.options)
						? q.options.map((opt, optIdx) => {
								const rec = opt as Record<string, unknown>;
								return {
									id: typeof rec.id === 'string' ? rec.id : `opt_${optIdx}`,
									label: typeof rec.label === 'string' ? rec.label : String(opt),
									description:
										typeof rec.description === 'string'
											? rec.description
											: undefined,
								};
							})
						: [],
					multiSelect: Boolean(q.multiSelect),
				}));

				this.eventEmitter.fire({
					type: 'interaction.question_requested',
					harnessId: this.id,
					sessionId,
					turnId,
					requestId,
					questions,
				});
			});
		}

		return Promise.reject(new Error(`Unsupported client method: ${method}`));
	}

	/** Extracts a `threadId` from a `thread/start`, `thread/resume`, or `thread/fork` response. */
	private extractThreadId(result: Record<string, unknown> | undefined): string {
		const thread = result?.thread as Record<string, unknown> | undefined;
		if (typeof thread?.id === 'string' && thread.id) {
			return thread.id;
		}
		if (typeof result?.threadId === 'string' && result.threadId) {
			return result.threadId;
		}
		return `codex-thread-${crypto.randomUUID()}`;
	}

	/** Emits `session.ready` with the latest {@link HarnessSessionInfo}. */
	private emitSessionReady(): void {
		this.eventEmitter.fire({
			type: 'session.ready',
			harnessId: this.id,
			session: this.sessionInfo,
		});
	}

	/** Fails active turns/interactions and emits a fatal error when `codex app-server` exits unexpectedly. */
	private handleProcessExit(code: number | null, signal: NodeJS.Signals | null): void {
		this.diagnostics.info(this.id, 'codex app-server exited', { code, signal });
		this.transport = undefined;

		if (this.disposed) {
			return;
		}

		const exitMessage = `Codex app-server exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'null'}).`;

		for (const [, pending] of this.pendingInteractions) {
			pending.reject(new Error(exitMessage));
		}
		this.pendingInteractions.clear();

		if (this.activeTurnId) {
			const turnId = this.activeTurnId;
			this.activeTurnId = undefined;
			this.eventEmitter.fire({
				type: 'turn.completed',
				harnessId: this.id,
				sessionId: this.sessionInfo.sessionId,
				turnId,
				status: 'error',
				error: exitMessage,
			});
		}

		this.eventEmitter.fire({
			type: 'harness.error',
			harnessId: this.id,
			sessionId: this.sessionInfo.sessionId || undefined,
			message: exitMessage,
			fatal: true,
		});
	}

	/** Returns the active transport or throws if `connect()` has not been called. */
	private requireTransport(): JsonRpcStdioTransport {
		if (!this.transport?.isAlive()) {
			throw new Error(`Codex adapter "${this.id}" is not connected.`);
		}
		return this.transport;
	}
}
