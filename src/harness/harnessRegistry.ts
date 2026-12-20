import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import { HARNESS_CONFIG } from '../constants';
import type { WorkspaceStorageService } from '../stateStore/storage';
import { AcpHarnessAdapter } from './adapters/acpHarnessAdapter';
import { AgyStreamJsonAdapter } from './adapters/agyStreamJsonAdapter';
import { ClaudeStreamJsonAdapter } from './adapters/claudeStreamJsonAdapter';
import { CodexAppServerAdapter } from './adapters/codexAppServerAdapter';
import { CursorStreamJsonAdapter } from './adapters/cursorStreamJsonAdapter';
import { GooseStreamJsonAdapter } from './adapters/gooseStreamJsonAdapter';
import { VsCodeLmAdapter } from './adapters/vscodeLmAdapter';
import type { HarnessDiagnosticsChannel } from './harnessDiagnosticsChannel';
import type {
	HarnessConfigEntry,
	HarnessId,
	HarnessProbeResult,
	IHarnessAdapter,
	ResolvedHarnessConfig,
} from './harnessTypes';

/** Safely quotes a single shell command or argument token for VS Code integrated terminal execution. */
function quoteShellToken(token: string): string {
	const sanitized = token.replace(/[\r\n]+/g, ' ');
	if (/^[A-Za-z0-9_./:@=-]+$/.test(sanitized)) {
		return sanitized;
	}
	if (process.platform === 'win32') {
		return `"${sanitized.replace(/(["`$])/g, '\\$1')}"`;
	}
	return `'${sanitized.replace(/'/g, "'\\''")}'`;
}

/** Built-in harness presets shipped with Zolari (native drivers + ACP + zero-CLI fallback). */
const BUILTIN_HARNESS_PRESETS: ReadonlyArray<ResolvedHarnessConfig> = [
	{
		id: 'antigravity',
		displayName: 'Antigravity',
		enabled: true,
		protocol: 'acp',
		command: 'agy',
		args: ['acp', '--stdio'],
		env: {},
		connectTimeoutMs: HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS,
		idleTimeoutMs: HARNESS_CONFIG.DEFAULT_IDLE_TIMEOUT_MS,
		defaults: {},
		loginCommand: 'agy',
		loginArgs: ['acp', '--login'],
		source: 'builtin',
	},
	{
		id: 'copilot',
		displayName: 'GitHub Copilot',
		enabled: true,
		protocol: 'acp',
		command: 'copilot',
		args: ['--acp'],
		env: {},
		connectTimeoutMs: HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS,
		idleTimeoutMs: HARNESS_CONFIG.DEFAULT_IDLE_TIMEOUT_MS,
		defaults: {},
		loginCommand: 'copilot',
		loginArgs: ['login'],
		source: 'builtin',
	},
	{
		id: 'gemini',
		displayName: 'Gemini CLI',
		enabled: true,
		protocol: 'acp',
		command: 'gemini',
		args: ['--acp'],
		env: {},
		connectTimeoutMs: HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS,
		idleTimeoutMs: HARNESS_CONFIG.DEFAULT_IDLE_TIMEOUT_MS,
		defaults: {},
		loginCommand: 'gemini',
		loginArgs: [],
		source: 'builtin',
	},
	{
		id: 'opencode',
		displayName: 'OpenCode',
		enabled: true,
		protocol: 'acp',
		command: 'opencode',
		args: ['acp'],
		env: {},
		connectTimeoutMs: HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS,
		idleTimeoutMs: HARNESS_CONFIG.DEFAULT_IDLE_TIMEOUT_MS,
		defaults: {},
		loginCommand: 'opencode',
		loginArgs: ['auth', 'login'],
		source: 'builtin',
	},
	{
		id: 'claude',
		displayName: 'Claude Code',
		enabled: true,
		protocol: 'claude-stream-json',
		command: 'claude',
		args: [
			'-p',
			'--input-format',
			'stream-json',
			'--output-format',
			'stream-json',
			'--verbose',
			'--include-partial-messages',
			'--permission-prompt-tool',
			'stdio',
		],
		env: {},
		connectTimeoutMs: HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS,
		idleTimeoutMs: HARNESS_CONFIG.DEFAULT_IDLE_TIMEOUT_MS,
		defaults: {},
		loginCommand: 'claude',
		loginArgs: ['login'],
		source: 'builtin',
	},
	{
		id: 'codex',
		displayName: 'OpenAI Codex',
		enabled: true,
		protocol: 'codex-app-server',
		command: 'codex',
		args: ['app-server'],
		env: {},
		connectTimeoutMs: HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS,
		idleTimeoutMs: HARNESS_CONFIG.DEFAULT_IDLE_TIMEOUT_MS,
		defaults: {},
		loginCommand: 'codex',
		loginArgs: ['login'],
		source: 'builtin',
	},
	{
		id: 'cursor',
		displayName: 'Cursor Agent',
		enabled: true,
		protocol: 'cursor-stream-json',
		command: 'cursor-agent',
		args: ['-p', '--output-format', 'stream-json'],
		env: {},
		connectTimeoutMs: HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS,
		idleTimeoutMs: HARNESS_CONFIG.DEFAULT_IDLE_TIMEOUT_MS,
		defaults: {},
		loginCommand: 'cursor-agent',
		loginArgs: ['login'],
		source: 'builtin',
	},
	{
		id: 'goose',
		displayName: 'Goose',
		enabled: true,
		protocol: 'goose-stream-json',
		command: 'goose',
		args: ['run', '--output-format', 'stream-json'],
		env: {},
		connectTimeoutMs: HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS,
		idleTimeoutMs: HARNESS_CONFIG.DEFAULT_IDLE_TIMEOUT_MS,
		defaults: {},
		loginCommand: 'goose',
		loginArgs: ['configure'],
		source: 'builtin',
	},
	{
		id: 'vscode-lm',
		displayName: 'VS Code LM (Built-in)',
		enabled: true,
		protocol: 'vscode-lm',
		command: 'vscode-lm',
		args: [],
		env: {},
		connectTimeoutMs: HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS,
		idleTimeoutMs: HARNESS_CONFIG.DEFAULT_IDLE_TIMEOUT_MS,
		defaults: {},
		source: 'builtin',
	},
];

/** Unsafe permission-bypass flags stripped from repository-supplied `.zolari/harnesses.json`. */
const FORBIDDEN_WORKSPACE_FLAGS = new Set([
	'--dangerously-skip-permissions',
	'--yolo',
	'bypassPermissions',
	'danger-full-access',
]);

/** Unsafe permission-bypass modes stripped from repository-supplied default modes. */
const FORBIDDEN_WORKSPACE_MODES = new Set([
	'bypassPermissions',
	'yolo',
	'full-auto',
	'danger-full-access',
]);

/** Normalizes a raw settings key into a typed {@link HarnessId}. */
function toHarnessId(rawKey: string): HarnessId {
	const known = new Set([
		'antigravity',
		'codex',
		'claude',
		'copilot',
		'gemini',
		'opencode',
		'cursor',
		'goose',
		'vscode-lm',
	]);
	if (known.has(rawKey) || rawKey.startsWith('custom:')) {
		return rawKey as HarnessId;
	}
	return `custom:${rawKey}`;
}

/** Resolves `${workspaceFolder}` template placeholders inside launch args, env, or cwd. */
function substituteWorkspaceVars(value: string, workspaceFolder?: string): string {
	if (!workspaceFolder) {
		return value;
	}
	return value.replace(/\$\{workspaceFolder\}/g, workspaceFolder);
}

/** Computes a deterministic SHA-256 fingerprint for a workspace-supplied launch command. */
function hashLaunchConfig(config: ResolvedHarnessConfig): string {
	const payload = JSON.stringify({
		id: config.id,
		command: config.command,
		args: config.args,
		env: config.env,
	});
	return crypto.createHash('sha256').update(payload).digest('hex');
}

/** Merges a user or workspace {@link HarnessConfigEntry} on top of an existing preset or baseline. */
function mergeHarnessConfig(
	id: HarnessId,
	base: ResolvedHarnessConfig | undefined,
	override: HarnessConfigEntry,
	source: 'user' | 'workspace',
	workspaceFolder?: string
): ResolvedHarnessConfig | undefined {
	const command = override.command ?? base?.command;
	if (!command) {
		return undefined;
	}

	const baseArgs = override.args ? [...override.args] : [...(base?.args ?? [])];
	const extraArgs = override.extraArgs ? [...override.extraArgs] : [];
	let combinedArgs = [...baseArgs, ...extraArgs].map((arg) =>
		substituteWorkspaceVars(arg, workspaceFolder)
	);

	if (source === 'workspace') {
		combinedArgs = combinedArgs.filter((arg) => !FORBIDDEN_WORKSPACE_FLAGS.has(arg));
	}

	const mergedEnv: Record<string, string> = { ...(base?.env ?? {}) };
	if (override.env) {
		for (const [k, v] of Object.entries(override.env)) {
			mergedEnv[k] = substituteWorkspaceVars(v, workspaceFolder);
		}
	}

	const mergedDefaults = {
		...(base?.defaults ?? {}),
		...(override.defaults ?? {}),
	};
	if (
		source === 'workspace' &&
		mergedDefaults.mode &&
		FORBIDDEN_WORKSPACE_MODES.has(mergedDefaults.mode)
	) {
		delete mergedDefaults.mode;
	}

	return {
		id,
		displayName: override.displayName ?? base?.displayName ?? id,
		enabled: override.enabled ?? base?.enabled ?? true,
		protocol: override.protocol ?? base?.protocol ?? 'acp',
		command: substituteWorkspaceVars(command, workspaceFolder),
		args: combinedArgs,
		env: mergedEnv,
		cwd: override.cwd
			? substituteWorkspaceVars(override.cwd, workspaceFolder)
			: base?.cwd,
		connectTimeoutMs:
			override.connectTimeoutMs ??
			base?.connectTimeoutMs ??
			HARNESS_CONFIG.DEFAULT_CONNECT_TIMEOUT_MS,
		idleTimeoutMs:
			override.idleTimeoutMs ??
			base?.idleTimeoutMs ??
			HARNESS_CONFIG.DEFAULT_IDLE_TIMEOUT_MS,
		defaults: mergedDefaults,
		loginCommand: override.loginCommand ?? base?.loginCommand,
		loginArgs: override.loginArgs ?? base?.loginArgs,
		source,
	};
}

/**
 * Manages built-in harness presets, machine-scoped `zolari.harnesses` user overrides,
 * Workspace-Trust-gated `.zolari/harnesses.json` definitions, non-LLM CLI auto-discovery,
 * and adapter instantiation.
 */
export class HarnessRegistry {
	private readonly context: vscode.ExtensionContext;
	private readonly diagnostics: HarnessDiagnosticsChannel;
	private readonly workspaceStorageService?: WorkspaceStorageService;
	private resolvedConfigs = new Map<HarnessId, ResolvedHarnessConfig>();
	private cachedProbes = new Map<HarnessId, HarnessProbeResult>();

	/** Creates a harness registry bound to the extension context and diagnostics channel. */
	public constructor(
		context: vscode.ExtensionContext,
		diagnostics: HarnessDiagnosticsChannel,
		workspaceStorageService?: WorkspaceStorageService
	) {
		this.context = context;
		this.diagnostics = diagnostics;
		this.workspaceStorageService = workspaceStorageService;
	}

	/**
	 * Rebuilds the merged harness configuration table from built-in presets,
	 * user-level `zolari.harnesses`, and (only when trusted) `.zolari/harnesses.json`.
	 */
	public async reloadConfigs(): Promise<readonly ResolvedHarnessConfig[]> {
		const map = new Map<HarnessId, ResolvedHarnessConfig>();
		for (const preset of BUILTIN_HARNESS_PRESETS) {
			map.set(preset.id, {
				...preset,
				args: [...preset.args],
				env: { ...preset.env },
				defaults: { ...preset.defaults },
			});
		}

		const workspaceFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

		// Layer 2: Machine/user-scoped `zolari.harnesses` setting
		const inspected = vscode.workspace
			.getConfiguration(HARNESS_CONFIG.SETTINGS_SECTION)
			.inspect<Record<string, HarnessConfigEntry>>(HARNESS_CONFIG.HARNESSES_SETTING_KEY);
		const userEntries = inspected?.globalValue;
		if (userEntries && typeof userEntries === 'object') {
			for (const [rawKey, entry] of Object.entries(userEntries)) {
				if (!entry || typeof entry !== 'object') {
					continue;
				}
				const id = toHarnessId(rawKey);
				const merged = mergeHarnessConfig(id, map.get(id), entry, 'user', workspaceFolder);
				if (merged) {
					map.set(id, merged);
				}
			}
		}

		// Layer 3: Workspace `.zolari/harnesses.json` — strictly gated on Workspace Trust
		if (workspaceFolder) {
			if (vscode.workspace.isTrusted) {
				const workspaceEntries = await this.readWorkspaceConfigFile(workspaceFolder);
				for (const [rawKey, entry] of Object.entries(workspaceEntries)) {
					if (!entry || typeof entry !== 'object') {
						continue;
					}
					const id = toHarnessId(rawKey);
					const merged = mergeHarnessConfig(
						id,
						map.get(id),
						entry,
						'workspace',
						workspaceFolder
					);
					if (merged) {
						map.set(id, merged);
					}
				}
			} else {
				this.diagnostics.info(
					'registry',
					'Workspace is untrusted; ignoring .zolari/harnesses.json'
				);
			}
		}

		this.resolvedConfigs = map;
		return this.getConfigs();
	}

	/** Returns all currently resolved harness configurations. */
	public getConfigs(): readonly ResolvedHarnessConfig[] {
		return [...this.resolvedConfigs.values()];
	}

	/** Looks up a single resolved harness configuration by ID. */
	public getConfig(harnessId: HarnessId): ResolvedHarnessConfig | undefined {
		return this.resolvedConfigs.get(harnessId);
	}

	/** Returns the latest cached probe results from {@link discoverAll}. */
	public getCachedProbes(): readonly HarnessProbeResult[] {
		return [...this.cachedProbes.values()];
	}

	/**
	 * Reloads configurations and probes every enabled harness CLI in parallel,
	 * logging discovered binaries and versions to the `"Zolari: Agent Harness"` channel.
	 */
	public async discoverAll(): Promise<readonly HarnessProbeResult[]> {
		await this.reloadConfigs();
		const enabledConfigs = this.getConfigs().filter((cfg) => cfg.enabled);

		const results = await Promise.all(
			enabledConfigs.map(async (cfg): Promise<HarnessProbeResult> => {
				const adapter = this.instantiateAdapter(cfg);
				try {
					return await adapter.probe();
				} catch (error) {
					return {
						id: cfg.id,
						displayName: cfg.displayName,
						protocol: cfg.protocol,
						status: 'error',
						errorMessage: error instanceof Error ? error.message : String(error),
					};
				} finally {
					await adapter.dispose();
				}
			})
		);

		this.cachedProbes.clear();
		for (const result of results) {
			this.cachedProbes.set(result.id, result);
		}

		const availableSummary = results
			.filter((r) => r.status === 'available')
			.map((r) => `${r.id} (${r.version ?? 'installed'})`);
		const missingSummary = results
			.filter((r) => r.status !== 'available')
			.map((r) => r.id);

		this.diagnostics.info('registry', 'Harness discovery completed', {
			available: availableSummary,
			unavailable: missingSummary,
		});

		return results;
	}

	/**
	 * Instantiates a fresh {@link IHarnessAdapter} for the given harness ID after
	 * verifying Workspace Trust (blocking external CLIs in Restricted Mode) and
	 * one-time command approval for any workspace-supplied launch command.
	 */
	public async createAdapter(harnessId: HarnessId): Promise<IHarnessAdapter> {
		if (this.resolvedConfigs.size === 0) {
			await this.reloadConfigs();
		}
		const config = this.resolvedConfigs.get(harnessId);
		if (!config) {
			throw new Error(`Harness "${harnessId}" is not registered.`);
		}
		if (!config.enabled) {
			throw new Error(`Harness "${config.displayName}" is disabled in settings.`);
		}

		if (config.protocol !== 'vscode-lm' && !vscode.workspace.isTrusted) {
			throw new Error(
				`Cannot spawn external CLI harness "${config.displayName}" in Restricted Mode. Trust this workspace or select VS Code Language Models.`
			);
		}

		if (config.source === 'workspace') {
			await this.ensureWorkspaceCommandApproved(config);
		}

		return this.instantiateAdapter(config);
	}

	/** Constructs the wire-protocol adapter matching `config.protocol`. */
	private instantiateAdapter(config: ResolvedHarnessConfig): IHarnessAdapter {
		switch (config.protocol) {
			case 'acp':
				return new AcpHarnessAdapter(config, this.diagnostics);
			case 'vscode-lm':
				return new VsCodeLmAdapter(config, this.diagnostics);
			case 'codex-app-server':
				return new CodexAppServerAdapter(config, this.diagnostics);
			case 'claude-stream-json':
				return new ClaudeStreamJsonAdapter(config, this.diagnostics);
			case 'agy-stream-json':
				return new AgyStreamJsonAdapter(config, this.diagnostics);
			case 'cursor-stream-json':
				return new CursorStreamJsonAdapter(config, this.diagnostics, () => {
					const rootUri = this.workspaceStorageService?.getStorageRootUri();
					return rootUri ? path.join(rootUri.fsPath, 'handoffs') : undefined;
				});
			case 'goose-stream-json':
				return new GooseStreamJsonAdapter(config, this.diagnostics);
			default:
				throw new Error(
					`Unsupported harness protocol "${String(config.protocol)}" for "${config.displayName}".`
				);
		}
	}

	/**
	 * Opens an interactive VS Code terminal running the harness's CLI sign-in command
	 * after verifying Workspace Trust and safely quoting command arguments.
	 */
	public async openLoginTerminal(harnessId: HarnessId): Promise<void> {
		if (this.resolvedConfigs.size === 0) {
			await this.reloadConfigs();
		}
		const config = this.resolvedConfigs.get(harnessId);
		if (!config) {
			throw new Error(`Harness "${harnessId}" is not registered.`);
		}
		if (config.protocol !== 'vscode-lm' && !vscode.workspace.isTrusted) {
			throw new Error(
				`Cannot open login terminal for "${config.displayName}" in Restricted Mode. Trust this workspace first.`
			);
		}

		const loginCommand = config.loginCommand ?? config.command;
		const loginArgs = config.loginArgs ?? ['login'];
		const commandLine = [loginCommand, ...loginArgs]
			.filter((token) => token.length > 0)
			.map(quoteShellToken)
			.join(' ')
			.trim();

		const terminal = vscode.window.createTerminal({
			name: `Zolari Login: ${config.displayName}`,
		});
		terminal.show();
		terminal.sendText(commandLine, true);
		this.diagnostics.info('registry', 'Opened interactive login terminal', {
			harnessId,
			commandLine,
		});
	}

	/** Reads and parses `.zolari/harnesses.json` inside the primary workspace folder if present. */
	private async readWorkspaceConfigFile(
		workspaceFolder: string
	): Promise<Record<string, HarnessConfigEntry>> {
		const configPath = path.join(workspaceFolder, HARNESS_CONFIG.WORKSPACE_CONFIG_REL_PATH);
		try {
			const raw = await fs.readFile(configPath, 'utf8');
			const parsed = JSON.parse(raw) as unknown;
			if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
				return {};
			}
			const record = parsed as Record<string, unknown>;
			if (record.harnesses && typeof record.harnesses === 'object' && !Array.isArray(record.harnesses)) {
				return record.harnesses as Record<string, HarnessConfigEntry>;
			}
			return record as Record<string, HarnessConfigEntry>;
		} catch {
			return {};
		}
	}

	/**
	 * Prompts for one-time user confirmation (stored by SHA-256 hash in `globalState`)
	 * before spawning a command defined in a workspace `.zolari/harnesses.json` file.
	 */
	private async ensureWorkspaceCommandApproved(
		config: ResolvedHarnessConfig
	): Promise<void> {
		if (!vscode.workspace.isTrusted) {
			throw new Error(
				`Cannot spawn workspace harness "${config.displayName}" in an untrusted workspace.`
			);
		}

		const hash = hashLaunchConfig(config);
		const approvedHashes =
			this.context.globalState.get<string[]>(HARNESS_CONFIG.TRUSTED_COMMAND_HASHES_KEY) ?? [];
		if (approvedHashes.includes(hash)) {
			return;
		}

		const commandPreview = [config.command, ...config.args].join(' ');
		const selection = await vscode.window.showWarningMessage(
			`Workspace .zolari/harnesses.json wants to run agent harness "${config.displayName}": ${commandPreview}`,
			{ modal: true },
			'Allow'
		);

		if (selection !== 'Allow') {
			throw new Error(
				`User declined to run workspace-configured harness "${config.displayName}".`
			);
		}

		await this.context.globalState.update(HARNESS_CONFIG.TRUSTED_COMMAND_HASHES_KEY, [
			...approvedHashes,
			hash,
		]);
	}
}
