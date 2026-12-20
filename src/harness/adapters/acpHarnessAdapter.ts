import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import type {
	ContentBlock,
	InitializeRequest,
	InitializeResponse,
	LoadSessionRequest,
	LoadSessionResponse,
	NewSessionRequest,
	NewSessionResponse,
	PromptRequest,
	PromptResponse,
	ReadTextFileRequest,
	ReadTextFileResponse,
	RequestPermissionRequest,
	RequestPermissionResponse,
	SessionNotification,
	SetSessionConfigOptionRequest,
	SetSessionModeRequest,
} from '@agentclientprotocol/sdk' with { 'resolution-mode': 'import' };
import {
	assertPathInsideRoot,
	isSensitivePath,
} from '../../stateStore/storage/pathSecurity';
import type { ToolCallKind, ToolCallLocation, ToolCallStatus } from '../../stateStore/messageStore';
import {
	buildSpawnSpec,
	probeCommandVersion,
	resolveExecutable,
} from '../executableResolver';
import type { HarnessDiagnosticsChannel } from '../harnessDiagnosticsChannel';
import {
	ApprovalDecision,
	ApprovalPromptOption,
	ApprovalResolution,
	createDefaultHarnessCapabilities,
	HarnessAuthMethod,
	HarnessCapabilities,
	HarnessConnectOptions,
	HarnessId,
	HarnessMcpServerConfig,
	HarnessOptionChoice,
	HarnessProbeResult,
	HarnessSessionConfig,
	HarnessSessionInfo,
	HarnessSlashCommand,
	IHarnessAdapter,
	NormalizedHarnessEvent,
	NormalizedTurnInput,
	ResolvedHarnessConfig,
	UserQuestionResolution,
} from '../harnessTypes';
import {
	JsonRpcIncomingRequest,
	JsonRpcRemoteError,
	JsonRpcStdioTransport,
} from '../jsonRpcStdioTransport';
import {
	translateToAcpContentBlocks,
	translateToXmlEnvelope,
} from '../promptContextTranslator';

interface PendingPermissionRequest {
	requestId: string;
	sessionId: string;
	turnId: string;
	options: ApprovalPromptOption[];
	resolve: (response: RequestPermissionResponse) => void;
	reject: (error: Error) => void;
}

/** Loose record type used when parsing vendor-specific ACP extensions safely. */
type UnknownRecord = Record<string, unknown>;

const ACP_PROTOCOL_VERSION = 1;
const ACP_AUTH_REQUIRED_CODE = -32000;

/** Safely narrows an unknown value to a plain object record. */
function asRecord(value: unknown): UnknownRecord | undefined {
	return value && typeof value === 'object' && !Array.isArray(value)
		? (value as UnknownRecord)
		: undefined;
}

/** Safely extracts a non-empty string field from a record. */
function asString(value: unknown): string | undefined {
	return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Maps an ACP `tool_call.kind` string into Zolari's normalized {@link ToolCallKind}. */
function mapAcpToolKind(kind: unknown): ToolCallKind {
	switch (kind) {
		case 'read':
			return 'read';
		case 'edit':
		case 'delete':
		case 'move':
			return 'edit';
		case 'execute':
			return 'command';
		case 'search':
		case 'fetch':
			return 'search';
		case 'think':
			return 'subagent';
		default:
			return 'other';
	}
}

/** Maps an ACP tool status string into Zolari's normalized {@link ToolCallStatus}. */
function mapAcpToolStatus(status: unknown): ToolCallStatus {
	switch (status) {
		case 'pending':
			return 'pending';
		case 'in_progress':
			return 'running';
		case 'completed':
			return 'completed';
		case 'failed':
			return 'failed';
		default:
			return 'running';
	}
}

/** Maps an ACP permission option kind string into Zolari's {@link ApprovalDecision}. */
function mapAcpPermissionKind(kind: unknown): ApprovalDecision {
	switch (kind) {
		case 'allow_once':
			return 'allow_once';
		case 'allow_always':
			return 'allow_session';
		case 'reject_once':
		case 'reject_always':
			return 'deny';
		default:
			return 'allow_once';
	}
}

/** Extracts file locations from heterogeneous ACP tool call payloads (`{ path }`, `{ uri }`, `{ filePath }`, or strings). */
function extractToolLocations(rawLocations: unknown): ToolCallLocation[] | undefined {
	if (!Array.isArray(rawLocations)) {
		return undefined;
	}
	const locations: ToolCallLocation[] = [];
	for (const entry of rawLocations) {
		if (typeof entry === 'string' && entry.trim().length > 0) {
			locations.push({ path: entry.trim() });
			continue;
		}
		const rec = asRecord(entry);
		const locPath =
			asString(rec?.path) ??
			asString(rec?.uri) ??
			asString(rec?.filePath) ??
			asString(rec?.file_path);
		if (locPath) {
			const line =
				typeof rec?.line === 'number'
					? rec.line
					: typeof rec?.startLine === 'number'
						? rec.startLine
						: undefined;
			locations.push({
				path: locPath,
				...(line !== undefined ? { line } : {}),
			});
		}
	}
	return locations.length > 0 ? locations : undefined;
}

/** Extracts auth method descriptors (including `_meta["terminal-auth"]`) from `InitializeResponse`. */
function parseAuthMethods(rawMethods: unknown): HarnessAuthMethod[] {
	if (!Array.isArray(rawMethods)) {
		return [];
	}
	const result: HarnessAuthMethod[] = [];
	for (const entry of rawMethods) {
		const rec = asRecord(entry);
		const id = asString(rec?.id);
		const name = asString(rec?.name);
		if (!id || !name) {
			continue;
		}
		const meta = asRecord(rec?._meta);
		const terminalAuth = asRecord(meta?.['terminal-auth']);
		const terminalArgs = Array.isArray(terminalAuth?.args)
			? terminalAuth.args.filter((arg): arg is string => typeof arg === 'string')
			: undefined;
		result.push({
			id,
			name,
			description: asString(rec?.description),
			terminalCommand: asString(terminalAuth?.command),
			terminalArgs,
		});
	}
	return result;
}

/** Converts Zolari MCP server configs into the ACP `session/new` `mcpServers` wire array. */
function serializeAcpMcpServers(
	servers?: HarnessMcpServerConfig[]
): NewSessionRequest['mcpServers'] {
	if (!servers || servers.length === 0) {
		return [];
	}
	const mapped: NewSessionRequest['mcpServers'] = [];
	for (const server of servers) {
		if (server.type === 'http' && server.url) {
			const headers = Object.entries(server.headers ?? {}).map(([name, value]) => ({
				name,
				value,
			}));
			mapped.push({
				type: 'http',
				name: server.name,
				url: server.url,
				headers,
			});
		} else if (server.type === 'stdio' && server.command) {
			const env = Object.entries(server.env ?? {}).map(([name, value]) => ({
				name,
				value,
			}));
			mapped.push({
				name: server.name,
				command: server.command,
				args: server.args ?? [],
				env,
			});
		}
	}
	return mapped;
}

/** Extracts option choices from an ACP `configOption.options` flat or grouped array. */
function parseConfigOptionChoices(rawOptions: unknown): HarnessOptionChoice[] {
	if (!Array.isArray(rawOptions)) {
		return [];
	}
	const choices: HarnessOptionChoice[] = [];
	for (const entry of rawOptions) {
		const rec = asRecord(entry);
		if (!rec) {
			continue;
		}
		if (Array.isArray(rec.options)) {
			choices.push(...parseConfigOptionChoices(rec.options));
			continue;
		}
		const id = asString(rec.value) ?? asString(rec.id);
		const label = asString(rec.name) ?? asString(rec.label) ?? id;
		if (id && label) {
			choices.push({
				id,
				label,
				description: asString(rec.description),
			});
		}
	}
	return choices;
}

/**
 * Universal Agent Client Protocol (ACP v1) adapter implementing {@link IHarnessAdapter}
 * over persistent bidirectional JSON-RPC 2.0 stdio. Connects to native ACP servers
 * (`agy acp`, `copilot --acp`, `gemini --acp`, `opencode acp`) as well as official
 * ACP bridges and custom user-configured ACP binaries.
 */
export class AcpHarnessAdapter implements IHarnessAdapter {
	public readonly id: HarnessId;
	public readonly displayName: string;
	public readonly protocol = 'acp' as const;

	private readonly config: ResolvedHarnessConfig;
	private readonly diagnostics: HarnessDiagnosticsChannel;
	private readonly eventEmitter = new vscode.EventEmitter<NormalizedHarnessEvent>();
	private transport: JsonRpcStdioTransport | undefined;
	private disposed = false;
	private capabilities: HarnessCapabilities = createDefaultHarnessCapabilities();
	private authMethods: HarnessAuthMethod[] = [];
	private readonly sessions = new Map<string, HarnessSessionInfo>();
	private readonly activeTurns = new Map<string, string>();
	/** Canonical resolved paths of user-attached files/images allowed for read-only ACP `fs/read_text_file`. */
	private readonly explicitlyAttachedPaths = new Set<string>();
	private readonly pendingPermissions = new Map<string, PendingPermissionRequest>();

	/** Creates an ACP adapter bound to a resolved harness configuration and diagnostics channel. */
	public constructor(
		config: ResolvedHarnessConfig,
		diagnostics: HarnessDiagnosticsChannel
	) {
		this.config = config;
		this.id = config.id;
		this.displayName = config.displayName;
		this.diagnostics = diagnostics;
	}

	/** Subscribes to normalized harness events emitted by this ACP connection. */
	public onEvent(listener: (event: NormalizedHarnessEvent) => void): vscode.Disposable {
		return this.eventEmitter.event(listener);
	}

	/** Probes the configured CLI binary via `--version` without calling any LLM endpoint. */
	public async probe(): Promise<HarnessProbeResult> {
		const env = { ...process.env, ...this.config.env };
		const result = await probeCommandVersion(this.config.command, ['--version'], 5_000, env);
		if (!result.executablePath) {
			return {
				id: this.id,
				displayName: this.displayName,
				protocol: this.protocol,
				status: 'missing',
				errorMessage: result.error,
			};
		}
		return {
			id: this.id,
			displayName: this.displayName,
			protocol: this.protocol,
			status: 'available',
			executablePath: result.executablePath,
			version: result.version,
		};
	}

	/**
	 * Resolves the harness binary, spawns the persistent stdio process, and runs
	 * the ACP `initialize` handshake to negotiate live capabilities.
	 */
	public async connect(options: HarnessConnectOptions): Promise<HarnessCapabilities> {
		if (this.transport?.isAlive()) {
			return this.capabilities;
		}

		const mergedEnv: NodeJS.ProcessEnv = {
			...process.env,
			...this.config.env,
			...options.env,
		};

		const resolved = await resolveExecutable(this.config.command, mergedEnv);
		if (!resolved) {
			throw new Error(
				`Harness "${this.displayName}" executable "${this.config.command}" was not found on PATH.`
			);
		}

		const spawnSpec = buildSpawnSpec(resolved, this.config.args);
		const connectTimeoutMs = options.connectTimeoutMs ?? this.config.connectTimeoutMs;

		const transport = new JsonRpcStdioTransport({
			harnessId: this.id,
			spawnSpec,
			cwd: options.cwd,
			env: mergedEnv,
			diagnostics: this.diagnostics,
			defaultTimeoutMs: connectTimeoutMs,
		});
		this.transport = transport;

		transport.onNotification((notification) => {
			this.handleNotification(notification.method, notification.params);
		});

		transport.setRequestHandler((request) => this.handleServerRequest(request));

		transport.onExit((code, signal) => {
			this.handleProcessExit(code, signal);
		});

		const initParams: InitializeRequest = {
			protocolVersion: ACP_PROTOCOL_VERSION,
			clientCapabilities: {
				fs: {
					readTextFile: true,
					writeTextFile: false,
				},
				terminal: false,
			},
			clientInfo: {
				name: 'zolari',
				title: 'Zolari',
				version: '0.0.1',
			},
		};

		const initResult = await transport.sendRequest<InitializeResponse>(
			'initialize',
			initParams,
			connectTimeoutMs
		);

		this.capabilities = this.parseInitializeCapabilities(initResult);
		this.authMethods = parseAuthMethods(initResult.authMethods);

		this.diagnostics.info(this.id, 'ACP initialized', {
			agentInfo: initResult.agentInfo,
			capabilities: this.capabilities,
			authMethodCount: this.authMethods.length,
		});

		return this.capabilities;
	}

	/** Creates a new ACP session via `session/new` and discovers models, modes, and effort options. */
	public async startSession(config: HarnessSessionConfig): Promise<HarnessSessionInfo> {
		const transport = this.requireTransport();
		const params: NewSessionRequest & { additionalDirectories?: string[] } = {
			cwd: config.cwd,
			mcpServers: serializeAcpMcpServers(config.mcpServers),
			...(config.additionalDirectories && config.additionalDirectories.length > 0
				? { additionalDirectories: config.additionalDirectories }
				: {}),
		};

		try {
			const response = await transport.sendRequest<NewSessionResponse>(
				'session/new',
				params,
				this.config.connectTimeoutMs
			);
			const sessionInfo = this.extractSessionInfo(response.sessionId, response);
			this.sessions.set(sessionInfo.sessionId, sessionInfo);
			this.eventEmitter.fire({
				type: 'session.ready',
				harnessId: this.id,
				session: sessionInfo,
			});
			return sessionInfo;
		} catch (error) {
			this.maybeEmitAuthRequired(error);
			throw error;
		}
	}

	/** Reloads an existing ACP session via `session/load` when supported by the agent. */
	public async resumeSession(
		sessionId: string,
		config: HarnessSessionConfig
	): Promise<HarnessSessionInfo> {
		const transport = this.requireTransport();
		const params: LoadSessionRequest = {
			sessionId,
			cwd: config.cwd,
			mcpServers: serializeAcpMcpServers(config.mcpServers),
		};

		try {
			const response = await transport.sendRequest<LoadSessionResponse>(
				'session/load',
				params,
				this.config.connectTimeoutMs
			);
			const sessionInfo = this.extractSessionInfo(sessionId, response ?? {});
			this.sessions.set(sessionInfo.sessionId, sessionInfo);
			this.eventEmitter.fire({
				type: 'session.ready',
				harnessId: this.id,
				session: sessionInfo,
			});
			if (config.modelId && sessionInfo.currentModelId !== config.modelId) {
				await this.setSessionOption(sessionInfo.sessionId, 'model', config.modelId).catch(
					() => undefined
				);
			}
			if (config.modeId && sessionInfo.currentModeId !== config.modeId) {
				await this.setSessionOption(sessionInfo.sessionId, 'mode', config.modeId).catch(
					() => undefined
				);
			}
			if (config.effortId && sessionInfo.currentEffortId !== config.effortId) {
				await this.setSessionOption(sessionInfo.sessionId, 'effort', config.effortId).catch(
					() => undefined
				);
			}
			return this.sessions.get(sessionInfo.sessionId) ?? sessionInfo;
		} catch (error) {
			this.maybeEmitAuthRequired(error);
			throw error;
		}
	}

	/**
	 * Updates a live session option (`model`, `mode`, `effort`, or custom config ID)
	 * via `session/set_config_option`, falling back to `session/set_mode` or `session/set_model`.
	 */
	public async setSessionOption(
		sessionId: string,
		key: 'model' | 'mode' | 'effort' | string,
		value: string | boolean
	): Promise<void> {
		const transport = this.requireTransport();
		const session = this.sessions.get(sessionId);
		const stringValue = String(value);

		const mappedConfigId =
			key === 'model'
				? session?.configOptionIds?.model
				: key === 'mode'
					? session?.configOptionIds?.mode
					: key === 'effort'
						? session?.configOptionIds?.effort
						: key;

		if (mappedConfigId) {
			const params: SetSessionConfigOptionRequest = {
				sessionId,
				configId: mappedConfigId,
				value: stringValue,
			};
			try {
				await transport.sendRequest('session/set_config_option', params);
				this.applyLocalSessionOptionUpdate(sessionId, key, stringValue);
				return;
			} catch (error) {
				if (key !== 'mode' && key !== 'model') {
					throw error;
				}
				this.diagnostics.debug(
					this.id,
					'session/set_config_option failed; falling back to legacy setter',
					error
				);
			}
		}

		if (key === 'mode') {
			const modeParams: SetSessionModeRequest = {
				sessionId,
				modeId: stringValue,
			};
			await transport.sendRequest('session/set_mode', modeParams);
			this.applyLocalSessionOptionUpdate(sessionId, 'mode', stringValue);
			return;
		}

		if (key === 'model') {
			try {
				await transport.sendRequest('session/set_model', {
					sessionId,
					modelId: stringValue,
				});
				this.applyLocalSessionOptionUpdate(sessionId, 'model', stringValue);
			} catch (error) {
				if (error instanceof JsonRpcRemoteError && error.code === -32601) {
					this.capabilities = { ...this.capabilities, liveModelSwitch: false };
				}
				throw error;
			}
		}
	}

	/**
	 * Translates the user prompt and context into ACP content blocks (or XML fallback),
	 * sends `session/prompt`, and streams updates until the RPC response completes.
	 */
	public async sendTurn(
		sessionId: string,
		input: NormalizedTurnInput
	): Promise<{ turnId: string }> {
		const transport = this.requireTransport();
		const turnId = crypto.randomUUID();
		this.activeTurns.set(sessionId, turnId);
		for (const ref of input.attachedContext ?? []) {
			if ((ref.kind === 'file' || ref.kind === 'image') && ref.path) {
				const resolved = path.resolve(ref.path);
				this.explicitlyAttachedPaths.add(
					process.platform === 'win32' ? resolved.toLowerCase() : resolved
				);
			}
		}

		let promptBlocks: ContentBlock[];
		if (this.capabilities.embeddedContextBlocks) {
			const currentBlocks = await translateToAcpContentBlocks(input);
			promptBlocks = input.historyTransfer
				? [{ type: 'text', text: input.historyTransfer.xmlEnvelope }, ...currentBlocks]
				: currentBlocks;
		} else {
			const currentXml = await translateToXmlEnvelope(input);
			const combined = input.historyTransfer
				? `${input.historyTransfer.xmlEnvelope}\n\n${currentXml}`
				: currentXml;
			promptBlocks = [{ type: 'text', text: combined }];
		}

		this.eventEmitter.fire({
			type: 'turn.started',
			harnessId: this.id,
			sessionId,
			turnId,
		});

		const params: PromptRequest = {
			sessionId,
			prompt: promptBlocks,
		};

		// Dispatch asynchronously so sendTurn returns immediately while streaming events flow.
		void transport
			.sendRequest<PromptResponse>('session/prompt', params, 0)
			.then((response) => {
				this.activeTurns.delete(sessionId);
				const responseRec = asRecord(response);
				const promptUsage = this.extractTurnUsageRecord(asRecord(responseRec?.usage));
				if (promptUsage) {
					this.eventEmitter.fire({
						type: 'usage.updated',
						harnessId: this.id,
						sessionId,
						turnId,
						usage: {
							turnUsage: promptUsage,
							...(promptUsage.costUsd !== undefined ? { costUsd: promptUsage.costUsd } : {}),
						},
					});
				}
				const stopReason = asString(responseRec?.stopReason);
				const status = stopReason === 'cancelled' ? 'cancelled' : 'success';
				this.eventEmitter.fire({
					type: 'turn.completed',
					harnessId: this.id,
					sessionId,
					turnId,
					status,
				});
			})
			.catch((error: unknown) => {
				this.activeTurns.delete(sessionId);
				this.maybeEmitAuthRequired(error);
				const message = error instanceof Error ? error.message : String(error);
				this.eventEmitter.fire({
					type: 'turn.completed',
					harnessId: this.id,
					sessionId,
					turnId,
					status: 'error',
					error: message,
				});
			});

		return { turnId };
	}

	/** Sends a cooperative `session/cancel` notification to stop the active turn. */
	public async cancelTurn(sessionId: string): Promise<void> {
		if (!this.transport?.isAlive()) {
			return;
		}
		this.transport.sendNotification('session/cancel', { sessionId });
	}

	/** Answers a pending ACP `session/request_permission` prompt from the user. */
	public async resolveInteraction(
		requestId: string,
		resolution: ApprovalResolution | UserQuestionResolution
	): Promise<void> {
		const pending = this.pendingPermissions.get(requestId);
		if (!pending) {
			return;
		}
		this.pendingPermissions.delete(requestId);

		if (resolution.kind !== 'approval') {
			pending.resolve({ outcome: { outcome: 'cancelled' } });
			return;
		}

		if (resolution.decision === 'cancel_turn') {
			pending.resolve({ outcome: { outcome: 'cancelled' } });
			await this.cancelTurn(pending.sessionId);
			return;
		}

		const matchedOption =
			pending.options.find((opt) => opt.decision === resolution.decision) ??
			pending.options[0];

		if (!matchedOption) {
			pending.resolve({ outcome: { outcome: 'cancelled' } });
			return;
		}

		pending.resolve({
			outcome: {
				outcome: 'selected',
				optionId: matchedOption.optionId,
			},
		});
	}

	/** Disposes the ACP transport, cancels pending approvals, and releases event emitters. */
	public async dispose(): Promise<void> {
		this.disposed = true;
		for (const [, pending] of this.pendingPermissions) {
			pending.reject(new Error(`Harness "${this.id}" disposed.`));
		}
		this.pendingPermissions.clear();
		this.activeTurns.clear();
		this.sessions.clear();

		if (this.transport) {
			const transport = this.transport;
			this.transport = undefined;
			await transport.dispose();
		}
		this.eventEmitter.dispose();
	}

	/** Returns the active transport or throws if `connect()` has not been called. */
	private requireTransport(): JsonRpcStdioTransport {
		if (!this.transport?.isAlive()) {
			throw new Error(`Harness "${this.displayName}" is not connected.`);
		}
		return this.transport;
	}

	/** Translates an ACP `InitializeResponse` into Zolari's boolean {@link HarnessCapabilities}. */
	private parseInitializeCapabilities(response: InitializeResponse): HarnessCapabilities {
		const agentCaps = asRecord(response.agentCapabilities);
		const promptCaps = asRecord(agentCaps?.promptCapabilities);
		const sessionCaps = asRecord(agentCaps?.sessionCapabilities);
		const mcpCaps = asRecord(agentCaps?.mcpCapabilities);

		return createDefaultHarnessCapabilities({
			streamingText: true,
			streamingThoughts: true,
			structuredPlans: true,
			fileDiffs: true,
			interactiveApprovals: true,
			midTurnCancel: true,
			ideFileSystemCallbacks: true,
			dynamicModels: true,
			liveModelSwitch: true,
			dynamicModes: true,
			dynamicEffortLevels: true,
			dynamicSlashCommands: true,
			contextWindowUsage: true,
			imageInput: Boolean(promptCaps?.image),
			audioInput: Boolean(promptCaps?.audio),
			embeddedContextBlocks: Boolean(promptCaps?.embeddedContext),
			sessionResume: Boolean(agentCaps?.loadSession || sessionCaps?.load || sessionCaps?.resume),
			sessionFork: Boolean(sessionCaps?.fork),
			sessionList: Boolean(sessionCaps?.list),
			multiRootDirs: Boolean(sessionCaps?.additionalDirectories),
			mcpServerInjection: Boolean(mcpCaps?.http || mcpCaps),
		});
	}

	/** Extracts normalized models, modes, effort levels, and config option IDs from a session payload. */
	private extractSessionInfo(sessionId: string, rawPayload: unknown): HarnessSessionInfo {
		const existing = this.sessions.get(sessionId);
		const payload = asRecord(rawPayload) ?? {};

		let models: HarnessOptionChoice[] | undefined = existing?.models
			? [...existing.models]
			: undefined;
		let currentModelId = existing?.currentModelId;
		let modes: HarnessOptionChoice[] | undefined = existing?.modes
			? [...existing.modes]
			: undefined;
		let currentModeId = existing?.currentModeId;
		let effortLevels: HarnessOptionChoice[] | undefined = existing?.effortLevels
			? [...existing.effortLevels]
			: undefined;
		let currentEffortId = existing?.currentEffortId;
		const configOptionIds = { ...existing?.configOptionIds };

		// Parse legacy / unstable `models` field
		const rawModels = asRecord(payload.models);
		if (rawModels && Array.isArray(rawModels.availableModels)) {
			models = [];
			for (const entry of rawModels.availableModels) {
				const rec = asRecord(entry);
				const id = asString(rec?.modelId) ?? asString(rec?.id);
				const label = asString(rec?.name) ?? id;
				if (id && label) {
					models.push({
						id,
						label,
						description: asString(rec?.description),
					});
				}
			}
			currentModelId = asString(rawModels.currentModelId) ?? currentModelId;
		}

		// Parse `modes` field
		const rawModes = asRecord(payload.modes);
		if (rawModes && Array.isArray(rawModes.availableModes)) {
			modes = [];
			for (const entry of rawModes.availableModes) {
				const rec = asRecord(entry);
				const id = asString(rec?.id);
				const label = asString(rec?.name) ?? id;
				if (id && label) {
					modes.push({
						id,
						label,
						description: asString(rec?.description),
					});
				}
			}
			currentModeId = asString(rawModes.currentModeId) ?? currentModeId;
		}

		// Parse ACP `configOptions` (orthogonal model / mode / thought_level selectors)
		if (Array.isArray(payload.configOptions)) {
			for (const entry of payload.configOptions) {
				const rec = asRecord(entry);
				const id = asString(rec?.id);
				const category = asString(rec?.category);
				const currentValue = asString(rec?.currentValue);
				const choices = parseConfigOptionChoices(rec?.options);
				if (!id) {
					continue;
				}
				if (category === 'model' || id === 'model') {
					configOptionIds.model = id;
					if (choices.length > 0) {
						models = choices;
					}
					if (currentValue) {
						currentModelId = currentValue;
					}
				} else if (category === 'mode' || id === 'mode') {
					configOptionIds.mode = id;
					if (choices.length > 0) {
						modes = choices;
					}
					if (currentValue) {
						currentModeId = currentValue;
					}
				} else if (
					category === 'thought_level' ||
					id === 'thought_level' ||
					id === 'effort' ||
					id === 'reasoning_effort'
				) {
					configOptionIds.effort = id;
					if (choices.length > 0) {
						effortLevels = choices;
					}
					if (currentValue) {
						currentEffortId = currentValue;
					}
				}
			}
		}

		return {
			sessionId,
			models,
			currentModelId,
			modes,
			currentModeId,
			effortLevels,
			currentEffortId,
			slashCommands: existing?.slashCommands,
			configOptionIds,
		};
	}

	/** Updates cached session option state after a successful `setSessionOption` RPC call. */
	private applyLocalSessionOptionUpdate(
		sessionId: string,
		key: string,
		value: string
	): void {
		const session = this.sessions.get(sessionId);
		if (!session) {
			return;
		}
		if (key === 'model') {
			session.currentModelId = value;
		} else if (key === 'mode') {
			session.currentModeId = value;
		} else if (key === 'effort') {
			session.currentEffortId = value;
		}
		this.eventEmitter.fire({
			type: 'session.ready',
			harnessId: this.id,
			session: { ...session },
		});
	}

	/** Routes inbound JSON-RPC notifications (`session/update`) to normalized harness events. */
	private handleNotification(method: string, params: unknown): void {
		if (method !== 'session/update') {
			this.diagnostics.debug(this.id, `Ignored unknown notification "${method}"`);
			return;
		}

		const notification = params as Partial<SessionNotification> | undefined;
		const sessionId = asString(notification?.sessionId);
		const update = asRecord(notification?.update);
		if (!sessionId || !update) {
			return;
		}

		const updateType = asString(update.sessionUpdate);
		const turnId = this.activeTurns.get(sessionId) ?? 'unknown';

		switch (updateType) {
			case 'agent_message_chunk': {
				const content = asRecord(update.content);
				const delta = this.extractAcpContentDelta(content);
				if (delta) {
					this.eventEmitter.fire({
						type: 'assistant.text.delta',
						harnessId: this.id,
						sessionId,
						turnId,
						delta,
					});
				}
				break;
			}

			case 'agent_thought_chunk': {
				const content = asRecord(update.content);
				const delta = asString(content?.text);
				if (delta) {
					this.eventEmitter.fire({
						type: 'assistant.thought.delta',
						harnessId: this.id,
						sessionId,
						turnId,
						delta,
					});
				}
				break;
			}

			case 'plan': {
				const rawEntries = Array.isArray(update.entries) ? update.entries : [];
				const steps = rawEntries
					.map((entry) => {
						const rec = asRecord(entry);
						const title = asString(rec?.content) ?? asString(rec?.title);
						const status = asString(rec?.status) ?? 'pending';
						return title ? { title, status } : undefined;
					})
					.filter((step): step is { title: string; status: string } => Boolean(step));
				this.eventEmitter.fire({
					type: 'plan.updated',
					harnessId: this.id,
					sessionId,
					turnId,
					steps,
				});
				break;
			}

			case 'tool_call': {
				const toolCallId = asString(update.toolCallId) ?? crypto.randomUUID();
				const title = asString(update.title) ?? 'Tool call';
				const kind = mapAcpToolKind(update.kind);
				const status = mapAcpToolStatus(update.status);
				const locations = extractToolLocations(update.locations);

				this.eventEmitter.fire({
					type: 'tool.started',
					harnessId: this.id,
					sessionId,
					turnId,
					toolCallId,
					kind,
					title,
					status,
					input: update.rawInput,
					locations,
				});
				this.emitToolContentDiffs(sessionId, turnId, toolCallId, update.content, 'diff.proposed');
				break;
			}

			case 'tool_call_update': {
				const toolCallId = asString(update.toolCallId);
				if (!toolCallId) {
					break;
				}
				const status = update.status ? mapAcpToolStatus(update.status) : undefined;
				const locations = extractToolLocations(update.locations);

				if (status === 'completed' || status === 'failed') {
					this.eventEmitter.fire({
						type: 'tool.completed',
						harnessId: this.id,
						sessionId,
						turnId,
						toolCallId,
						status,
						output: update.rawOutput,
						locations,
					});
					this.emitToolContentDiffs(sessionId, turnId, toolCallId, update.content, 'diff.applied');
				} else {
					this.eventEmitter.fire({
						type: 'tool.updated',
						harnessId: this.id,
						sessionId,
						turnId,
						toolCallId,
						kind: update.kind ? mapAcpToolKind(update.kind) : undefined,
						title: asString(update.title),
						status,
						input: update.rawInput,
						output: update.rawOutput,
						locations,
					});
					this.emitToolContentDiffs(sessionId, turnId, toolCallId, update.content, 'diff.proposed');
				}
				break;
			}

			case 'available_commands_update': {
				const rawCommands = Array.isArray(update.availableCommands)
					? update.availableCommands
					: [];
				const slashCommands: HarnessSlashCommand[] = [];
				for (const entry of rawCommands) {
					const rec = asRecord(entry);
					const name = asString(rec?.name);
					if (!name) {
						continue;
					}
					const inputRec = asRecord(rec?.input);
					slashCommands.push({
						name,
						description: asString(rec?.description) ?? '',
						inputHint: asString(inputRec?.hint),
					});
				}
				const session = this.sessions.get(sessionId) ?? { sessionId };
				const updated: HarnessSessionInfo = { ...session, slashCommands };
				this.sessions.set(sessionId, updated);
				this.eventEmitter.fire({
					type: 'session.ready',
					harnessId: this.id,
					session: updated,
				});
				break;
			}

			case 'current_mode_update': {
				const modeId = asString(update.currentModeId);
				if (modeId) {
					this.applyLocalSessionOptionUpdate(sessionId, 'mode', modeId);
				}
				break;
			}

			case 'config_option_update': {
				const updated = this.extractSessionInfo(sessionId, {
					configOptions: update.configOptions,
				});
				this.sessions.set(sessionId, updated);
				this.eventEmitter.fire({
					type: 'session.ready',
					harnessId: this.id,
					session: updated,
				});
				break;
			}

			case 'usage_update': {
				const used = typeof update.used === 'number' ? update.used : undefined;
				const size = typeof update.size === 'number' ? update.size : undefined;
				const costRec = asRecord(update.cost);
				const costUsd = typeof costRec?.amount === 'number' ? costRec.amount : undefined;
				const turnUsage = this.extractTurnUsageRecord(
					asRecord(update.usage) ?? update,
					costUsd
				);
				this.eventEmitter.fire({
					type: 'usage.updated',
					harnessId: this.id,
					sessionId,
					turnId: turnId === 'unknown' ? undefined : turnId,
					usage: {
						...(turnUsage ? { turnUsage } : {}),
						...(used !== undefined && size !== undefined
							? { contextWindow: { used, size } }
							: {}),
						...(costUsd !== undefined ? { costUsd } : {}),
					},
				});
				break;
			}

			default:
				this.diagnostics.debug(this.id, `Ignored forward-compatible sessionUpdate "${updateType ?? 'unknown'}"`);
				break;
		}
	}

	/** Extracts normalized token counts from an ACP `PromptResponse.usage` or `usage_update` object. */
	private extractTurnUsageRecord(
		raw: Record<string, unknown> | undefined,
		fallbackCostUsd?: number
	):
		| {
				inputTokens: number;
				cachedInputTokens: number;
				outputTokens: number;
				reasoningTokens?: number;
				costUsd?: number;
		  }
		| undefined {
		if (!raw) {
			return undefined;
		}
		const num = (v: unknown): number | undefined =>
			typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
		const rawInputTokens = num(raw.inputTokens) ?? num(raw.input_tokens) ?? 0;
		const outputTokens = num(raw.outputTokens) ?? num(raw.output_tokens) ?? 0;
		const cachedInputTokens =
			num(raw.cachedReadTokens) ??
			num(raw.cached_read_tokens) ??
			num(raw.cachedInputTokens) ??
			num(raw.cached_input_tokens) ??
			0;
		const cachedWriteTokens =
			num(raw.cachedWriteTokens) ??
			num(raw.cached_write_tokens) ??
			num(raw.cacheCreationInputTokens) ??
			num(raw.cache_creation_input_tokens) ??
			0;
		const reasoningTokens =
			num(raw.thoughtTokens) ??
			num(raw.thought_tokens) ??
			num(raw.reasoningTokens) ??
			num(raw.reasoning_tokens);
		const reportedTotalTokens = num(raw.totalTokens) ?? num(raw.total_tokens);
		const costRec = asRecord(raw.cost);
		const costUsd =
			fallbackCostUsd ??
			num(raw.costUsd) ??
			num(raw.cost_usd) ??
			num(costRec?.amount);

		// Normalize `inputTokens` to total input tokens (including cached reads/writes).
		// ACP agents vary: Antigravity/Anthropic report `inputTokens` excluding `cachedReadTokens`,
		// whereas OpenAI-style agents include cached tokens inside `inputTokens`.
		let inputTokens = rawInputTokens;
		if (cachedInputTokens > 0 || cachedWriteTokens > 0) {
			let isDisjoint = cachedInputTokens > rawInputTokens;
			if (!isDisjoint && reportedTotalTokens !== undefined && reportedTotalTokens > 0) {
				const reasoning = reasoningTokens ?? 0;
				const inclusiveError = Math.min(
					Math.abs(rawInputTokens + outputTokens - reportedTotalTokens),
					Math.abs(rawInputTokens + outputTokens + reasoning - reportedTotalTokens)
				);
				const disjointInput = rawInputTokens + cachedInputTokens + cachedWriteTokens;
				const disjointError = Math.min(
					Math.abs(disjointInput + outputTokens - reportedTotalTokens),
					Math.abs(disjointInput + outputTokens + reasoning - reportedTotalTokens)
				);
				if (disjointError < inclusiveError) {
					isDisjoint = true;
				}
			}
			if (isDisjoint) {
				inputTokens = rawInputTokens + cachedInputTokens + cachedWriteTokens;
			}
		}

		if (
			inputTokens === 0 &&
			outputTokens === 0 &&
			cachedInputTokens === 0 &&
			(reasoningTokens ?? 0) === 0
		) {
			return undefined;
		}
		return {
			inputTokens,
			cachedInputTokens,
			outputTokens,
			...(reasoningTokens !== undefined ? { reasoningTokens } : {}),
			...(costUsd !== undefined ? { costUsd } : {}),
		};
	}

	/** Normalizes ACP `agent_message_chunk` content blocks (`text`, `resource_link`, `resource`, `image`) into Markdown text. */
	private extractAcpContentDelta(content: Record<string, unknown> | undefined): string | undefined {
		if (!content) {
			return undefined;
		}
		const text = asString(content.text);
		if (text) {
			return text;
		}
		const contentType = asString(content.type);
		if (contentType === 'resource_link') {
			const uri = asString(content.uri);
			if (!uri) {
				return undefined;
			}
			const label = asString(content.name) ?? asString(content.title) ?? uri;
			return `[${label}](${uri})`;
		}
		if (contentType === 'resource') {
			const resource = asRecord(content.resource);
			const uri = asString(resource?.uri);
			const resText = asString(resource?.text);
			if (resText) {
				const header = uri ? `[${uri}](${uri})\n` : '';
				return `${header}\`\`\`\n${resText}\n\`\`\`\n`;
			}
			if (uri) {
				return `[${uri}](${uri})`;
			}
		}
		if (contentType === 'image') {
			const mimeType = asString(content.mimeType) ?? 'image';
			return `\n> [Image attachment: ${mimeType}]\n`;
		}
		return undefined;
	}

	/** Extracts any ACP `diff` entries from `tool_call` content and emits normalized diff events. */
	private emitToolContentDiffs(
		sessionId: string,
		turnId: string,
		toolCallId: string,
		rawContent: unknown,
		eventType: 'diff.proposed' | 'diff.applied'
	): void {
		if (!Array.isArray(rawContent)) {
			return;
		}
		for (const item of rawContent) {
			const rec = asRecord(item);
			if (rec?.type !== 'diff') {
				continue;
			}
			const filePath = asString(rec.path);
			if (!filePath) {
				continue;
			}
			this.eventEmitter.fire({
				type: eventType,
				harnessId: this.id,
				sessionId,
				turnId,
				toolCallId,
				diff: {
					filePath,
					oldText: typeof rec.oldText === 'string' ? rec.oldText : undefined,
					newText: typeof rec.newText === 'string' ? rec.newText : undefined,
				},
			});
		}
	}

	/** Handles server-to-client JSON-RPC requests (`session/request_permission`, `fs/read_text_file`). */
	private async handleServerRequest(request: JsonRpcIncomingRequest): Promise<unknown> {
		switch (request.method) {
			case 'session/request_permission':
				return this.handlePermissionRequest(request.params as RequestPermissionRequest);
			case 'fs/read_text_file':
				return this.handleReadTextFileRequest(request.params as ReadTextFileRequest);
			default:
				throw new JsonRpcRemoteError({
					code: -32601,
					message: `Unsupported client method: ${request.method}`,
				});
		}
	}

	/** Emits `interaction.approval_requested` and suspends until {@link resolveInteraction} answers. */
	private handlePermissionRequest(
		params: RequestPermissionRequest
	): Promise<RequestPermissionResponse> {
		const requestId = crypto.randomUUID();
		const sessionId = params.sessionId;
		const turnId = this.activeTurns.get(sessionId) ?? 'unknown';
		const toolCall = asRecord(params.toolCall);
		const title = asString(toolCall?.title) ?? 'Approve tool action';
		const kindRaw = asString(toolCall?.kind);
		const kind =
			kindRaw === 'execute'
				? 'command'
				: kindRaw === 'edit' || kindRaw === 'delete' || kindRaw === 'move'
					? 'fileChange'
					: 'other';

		const options: ApprovalPromptOption[] = (params.options ?? []).map((opt) => ({
			optionId: opt.optionId,
			decision: mapAcpPermissionKind(opt.kind),
			label: opt.name,
		}));

		return new Promise<RequestPermissionResponse>((resolve, reject) => {
			this.pendingPermissions.set(requestId, {
				requestId,
				sessionId,
				turnId,
				options,
				resolve,
				reject,
			});

			this.eventEmitter.fire({
				type: 'interaction.approval_requested',
				harnessId: this.id,
				sessionId,
				turnId,
				requestId,
				kind,
				title,
				details:
					toolCall?.rawInput !== undefined
						? JSON.stringify(toolCall.rawInput, null, 2)
						: undefined,
				options,
				canModifyInput: false,
			});
		});
	}

	/**
	 * Serves `fs/read_text_file` directly from open VS Code editor buffers first so
	 * agents see unsaved changes, falling back to reading from disk with optional line slicing.
	 * Restricts reads strictly to files inside the current workspace folders and blocks
	 * sensitive host credential directories (`.ssh`, `.aws`, `.gnupg`) as well as symlink escapes.
	 */
	private async handleReadTextFileRequest(
		params: ReadTextFileRequest
	): Promise<ReadTextFileResponse> {
		const targetPath = path.resolve(params.path);
		await this.assertReadableWorkspaceFile(targetPath);

		const lowerTarget = targetPath.toLowerCase();
		const openDoc = vscode.workspace.textDocuments.find(
			(doc) =>
				doc.uri.scheme === 'file' &&
				path.resolve(doc.uri.fsPath).toLowerCase() === lowerTarget
		);

		let fullText: string;
		if (openDoc) {
			fullText = openDoc.getText();
		} else {
			fullText = await fs.readFile(targetPath, 'utf8');
		}

		if (
			(params.line === undefined || params.line === null) &&
			(params.limit === undefined || params.limit === null)
		) {
			return { content: fullText };
		}

		const lines = fullText.split(/\r?\n/);
		const startIdx = Math.max(0, (params.line ?? 1) - 1);
		const sliced =
			params.limit !== undefined && params.limit !== null
				? lines.slice(startIdx, startIdx + Math.max(0, params.limit))
				: lines.slice(startIdx);
		return { content: sliced.join('\n') };
	}

	/** Verifies that an ACP `fs/read_text_file` target lies inside a workspace folder (or is an explicitly user-attached file) and is not a sensitive path. */
	private async assertReadableWorkspaceFile(targetPath: string): Promise<void> {
		if (isSensitivePath(targetPath)) {
			throw new JsonRpcRemoteError({
				code: -32602,
				message: 'Access denied: reading protected credential directories is not permitted.',
			});
		}

		const resolvedTarget = path.resolve(targetPath);
		const normalizedTargetKey =
			process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;
		const isExplicitAttachment = this.explicitlyAttachedPaths.has(normalizedTargetKey);

		const workspaceRoots = (vscode.workspace.workspaceFolders ?? [])
			.filter((folder) => folder.uri.scheme === 'file')
			.map((folder) => folder.uri.fsPath);
		if (workspaceRoots.length === 0 && !isExplicitAttachment) {
			throw new JsonRpcRemoteError({
				code: -32602,
				message: 'Access denied: no local workspace folder is open.',
			});
		}

		let matchedRoot: string | undefined;
		for (const root of workspaceRoots) {
			try {
				assertPathInsideRoot(root, targetPath);
				matchedRoot = root;
				break;
			} catch {
				// Continue checking remaining multi-root workspace folders.
			}
		}
		if (!matchedRoot && !isExplicitAttachment) {
			throw new JsonRpcRemoteError({
				code: -32602,
				message: 'Access denied: requested path is outside the current workspace.',
			});
		}

		// Verify symlink realpath containment when the file exists on disk.
		try {
			const realTarget = await fs.realpath(targetPath);
			if (isSensitivePath(realTarget)) {
				throw new JsonRpcRemoteError({
					code: -32602,
					message: 'Access denied: resolved path targets a protected credential directory.',
				});
			}
			if (matchedRoot) {
				const realRoot = await fs.realpath(matchedRoot);
				assertPathInsideRoot(realRoot, realTarget);
			}
		} catch (error) {
			if (error instanceof JsonRpcRemoteError) {
				throw error;
			}
			const code =
				error && typeof error === 'object' && 'code' in error
					? (error as { code?: unknown }).code
					: undefined;
			if (code === 'ENOENT') {
				return;
			}
			throw new JsonRpcRemoteError({
				code: -32602,
				message: 'Access denied: resolved path escapes the current workspace.',
			});
		}
	}

	/** Emits `harness.auth_required` when an RPC error indicates missing authentication. */
	private maybeEmitAuthRequired(error: unknown): void {
		const isAuthError =
			(error instanceof JsonRpcRemoteError && error.code === ACP_AUTH_REQUIRED_CODE) ||
			(error instanceof Error && /auth|login|unauthenticated|sign in/i.test(error.message));
		if (!isAuthError) {
			return;
		}

		const terminalAuthMethod = this.authMethods.find((method) => method.terminalCommand);
		const terminalLoginCommand = terminalAuthMethod?.terminalCommand
			? [terminalAuthMethod.terminalCommand, ...(terminalAuthMethod.terminalArgs ?? [])].join(' ')
			: this.config.loginCommand
				? [this.config.loginCommand, ...(this.config.loginArgs ?? [])].join(' ')
				: undefined;

		this.eventEmitter.fire({
			type: 'harness.auth_required',
			harnessId: this.id,
			authMethods: this.authMethods,
			terminalLoginCommand,
			message: error instanceof Error ? error.message : String(error),
		});
	}

	/** Fails any active turns and pending approval prompts when the child process exits unexpectedly. */
	private handleProcessExit(code: number | null, signal: NodeJS.Signals | null): void {
		this.transport = undefined;
		if (this.disposed) {
			return;
		}

		const exitMessage = `Harness "${this.displayName}" exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'null'}).`;

		for (const [, pending] of this.pendingPermissions) {
			pending.reject(
				new Error(`Harness "${this.displayName}" exited while waiting for approval.`)
			);
		}
		this.pendingPermissions.clear();

		for (const [sessionId, turnId] of this.activeTurns) {
			this.eventEmitter.fire({
				type: 'turn.completed',
				harnessId: this.id,
				sessionId,
				turnId,
				status: 'error',
				error: exitMessage,
			});
		}
		this.activeTurns.clear();

		this.eventEmitter.fire({
			type: 'harness.error',
			harnessId: this.id,
			message: exitMessage,
			fatal: true,
		});
	}
}
