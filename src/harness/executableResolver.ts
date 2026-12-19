import { spawn } from 'child_process';
import * as fs from 'fs/promises';
import * as path from 'path';
import { LOG_SCOPES } from '../constants';
import { logger } from '../utils/logger/logger';

/** Strategy chosen to launch a resolved executable safely without `shell: true`. */
export type ExecutableLaunchKind = 'direct' | 'node-script' | 'cmd-shim' | 'ps1-shim';

/** Resolved filesystem path and safe launch metadata for an external CLI binary. */
export interface ResolvedExecutable {
	originalCommand: string;
	executablePath: string;
	kind: ExecutableLaunchKind;
	/** Underlying JS entrypoint when an npm `.cmd` shim is unwrapped to run via `process.execPath`. */
	nodeEntrypointPath?: string;
}

/** Concrete `child_process.spawn` arguments guaranteed to run with `shell: false`. */
export interface SpawnSpec {
	command: string;
	args: string[];
	shell: false;
	/** Required environment overrides for this launch strategy (e.g., `ELECTRON_RUN_AS_NODE=1` for `node-script`). */
	env?: NodeJS.ProcessEnv;
}

/** Result of probing a CLI binary for existence and version string. */
export interface CommandVersionProbeResult {
	executablePath?: string;
	version?: string;
	error?: string;
}

const DEFAULT_WINDOWS_PATHEXT = ['.exe', '.cmd', '.bat', '.ps1', '.com'];
const DEFAULT_VERSION_TIMEOUT_MS = 5_000;

/**
 * Inline ESM preload passed via `--import` when launching unwrapped Windows npm `.cmd`
 * entrypoints through Electron's `process.execPath` (`ELECTRON_RUN_AS_NODE=1`).
 * Defaults `windowsHide: true` on `child_process` calls (and syncs built-in ESM exports)
 * so npm wrappers like `@openai/codex` and `@github/copilot` do not spawn visible
 * Windows console/Terminal windows when launching their native `.exe` binaries.
 */
const WINDOWS_HIDE_PRELOAD_SOURCE = [
	'import cp from "node:child_process";',
	'import { syncBuiltinESMExports } from "node:module";',
	'for (const fn of ["spawn", "spawnSync", "execFile", "execFileSync"]) {',
	'  const orig = cp[fn];',
	'  if (typeof orig !== "function") continue;',
	'  cp[fn] = function (...a) {',
	'    const i = Array.isArray(a[1]) ? 2 : 1;',
	'    const v = a[i];',
	'    if (v && typeof v === "object" && !Array.isArray(v)) {',
	'      if (v.windowsHide === undefined) a[i] = { ...v, windowsHide: true };',
	'    } else if (typeof v === "function") {',
	'      a.splice(i, 0, { windowsHide: true });',
	'    } else if (v === undefined) {',
	'      a[i] = { windowsHide: true };',
	'    }',
	'    return orig.apply(this, a);',
	'  };',
	'}',
	'syncBuiltinESMExports();',
].join('\n');

const WINDOWS_HIDE_PRELOAD_DATA_URL = `data:text/javascript;base64,${Buffer.from(
	WINDOWS_HIDE_PRELOAD_SOURCE,
	'utf8'
).toString('base64')}`;

/** Checks whether a filesystem path exists and is a regular file. */
async function isExistingFile(filePath: string): Promise<boolean> {
	try {
		const stat = await fs.stat(filePath);
		return stat.isFile();
	} catch {
		return false;
	}
}

/**
 * Inspects a Windows npm `.cmd` shim to extract its underlying Node `.js` entrypoint
 * so Zolari can invoke `process.execPath` directly without spawning `cmd.exe`.
 */
async function extractNpmShimEntrypoint(cmdPath: string): Promise<string | undefined> {
	try {
		const content = await fs.readFile(cmdPath, 'utf8');
		const match = content.match(/"%(?:~dp0|dp0%)\\([^"]+\.(?:c?js|mjs))"/i);
		if (!match) {
			return undefined;
		}
		const candidate = path.resolve(path.dirname(cmdPath), match[1]);
		return (await isExistingFile(candidate)) ? candidate : undefined;
	} catch {
		return undefined;
	}
}

/** Builds a {@link ResolvedExecutable} descriptor from a confirmed file path. */
async function classifyResolvedPath(
	originalCommand: string,
	resolvedPath: string
): Promise<ResolvedExecutable> {
	if (process.platform !== 'win32') {
		return {
			originalCommand,
			executablePath: resolvedPath,
			kind: 'direct',
		};
	}

	const ext = path.extname(resolvedPath).toLowerCase();
	if (ext === '.cmd' || ext === '.bat') {
		const nodeEntrypointPath = await extractNpmShimEntrypoint(resolvedPath);
		if (nodeEntrypointPath) {
			return {
				originalCommand,
				executablePath: resolvedPath,
				kind: 'node-script',
				nodeEntrypointPath,
			};
		}
		return {
			originalCommand,
			executablePath: resolvedPath,
			kind: 'cmd-shim',
		};
	}

	if (ext === '.ps1') {
		const baseWithoutExt = resolvedPath.slice(0, -ext.length);
		for (const preferredExt of ['.exe', '.cmd', '.bat']) {
			const sibling = `${baseWithoutExt}${preferredExt}`;
			if (await isExistingFile(sibling)) {
				return classifyResolvedPath(originalCommand, sibling);
			}
		}
		return {
			originalCommand,
			executablePath: resolvedPath,
			kind: 'ps1-shim',
		};
	}

	return {
		originalCommand,
		executablePath: resolvedPath,
		kind: 'direct',
	};
}

/** Returns ordered Windows executable extensions from `PATHEXT` with `.exe` prioritized. */
function getWindowsExtensions(env: NodeJS.ProcessEnv): string[] {
	const raw = env.PATHEXT ?? env.PathExt;
	if (!raw) {
		return DEFAULT_WINDOWS_PATHEXT;
	}
	const parsed = raw
		.split(';')
		.map((ext) => ext.trim().toLowerCase())
		.filter((ext) => ext.startsWith('.'));
	const unique = new Set<string>(['.exe', ...parsed, '.cmd', '.bat', '.ps1']);
	return [...unique];
}

/**
 * Resolves a command name or explicit path against `PATH` (and Windows `PATHEXT`)
 * and classifies how to spawn it safely without shell interpolation.
 *
 * @example
 * const resolved = await resolveExecutable('agy');
 * if (resolved) {
 * 	const spec = buildSpawnSpec(resolved, ['acp', '--stdio']);
 * }
 */
export async function resolveExecutable(
	command: string,
	env: NodeJS.ProcessEnv = process.env
): Promise<ResolvedExecutable | undefined> {
	const trimmed = command.trim();
	if (!trimmed) {
		return undefined;
	}

	const isWin = process.platform === 'win32';
	const extensions = isWin ? getWindowsExtensions(env) : [''];
	const hasPathSeparator = trimmed.includes('/') || trimmed.includes('\\');

	if (hasPathSeparator) {
		const directPath = path.resolve(trimmed);
		if (await isExistingFile(directPath)) {
			const resolved = await classifyResolvedPath(trimmed, directPath);
			logger.debug(LOG_SCOPES.HARNESS, '[resolver] Resolved explicit executable', () => ({
				command: trimmed,
				executablePath: resolved.executablePath,
				kind: resolved.kind,
				...(resolved.nodeEntrypointPath
					? { nodeEntrypointPath: resolved.nodeEntrypointPath }
					: {}),
			}));
			return resolved;
		}
		if (isWin && !path.extname(directPath)) {
			for (const ext of extensions) {
				const candidate = `${directPath}${ext}`;
				if (await isExistingFile(candidate)) {
					const resolved = await classifyResolvedPath(trimmed, candidate);
					logger.debug(LOG_SCOPES.HARNESS, '[resolver] Resolved explicit executable', () => ({
						command: trimmed,
						executablePath: resolved.executablePath,
						kind: resolved.kind,
						...(resolved.nodeEntrypointPath
							? { nodeEntrypointPath: resolved.nodeEntrypointPath }
							: {}),
					}));
					return resolved;
				}
			}
		}
		logger.debug(LOG_SCOPES.HARNESS, '[resolver] Explicit executable not found', () => ({
			command: trimmed,
			directPath,
		}));
		return undefined;
	}

	const pathValue = env.PATH ?? env.Path ?? '';
	const searchDirs = pathValue
		.split(path.delimiter)
		.map((dir) => dir.trim().replace(/^"(.*)"$/, '$1'))
		.filter((dir) => dir.length > 0);

	const commandHasExt = isWin && path.extname(trimmed).length > 0;
	const candidateExts = isWin ? (commandHasExt ? [''] : extensions) : [''];

	for (const dir of searchDirs) {
		for (const ext of candidateExts) {
			const candidate = path.join(dir, `${trimmed}${ext}`);
			if (await isExistingFile(candidate)) {
				const resolved = await classifyResolvedPath(trimmed, candidate);
				logger.debug(LOG_SCOPES.HARNESS, '[resolver] Resolved executable on PATH', () => ({
					command: trimmed,
					executablePath: resolved.executablePath,
					kind: resolved.kind,
					...(resolved.nodeEntrypointPath
						? { nodeEntrypointPath: resolved.nodeEntrypointPath }
						: {}),
				}));
				return resolved;
			}
		}
	}

	logger.debug(LOG_SCOPES.HARNESS, '[resolver] Executable not found on PATH', () => ({
		command: trimmed,
		searchedDirCount: searchDirs.length,
	}));
	return undefined;
}

/**
 * Converts a {@link ResolvedExecutable} and argument array into a concrete
 * `child_process.spawn` specification that always runs with `shell: false`.
 */
export function buildSpawnSpec(
	resolved: ResolvedExecutable,
	args: readonly string[]
): SpawnSpec {
	switch (resolved.kind) {
		case 'node-script':
			return {
				command: process.execPath,
				args:
					process.platform === 'win32'
						? ['--import', WINDOWS_HIDE_PRELOAD_DATA_URL, resolved.nodeEntrypointPath!, ...args]
						: [resolved.nodeEntrypointPath!, ...args],
				shell: false,
				env: { ELECTRON_RUN_AS_NODE: '1' },
			};
		case 'cmd-shim':
			return {
				command: process.env.ComSpec || 'cmd.exe',
				args: ['/d', '/s', '/c', resolved.executablePath, ...args],
				shell: false,
			};
		case 'ps1-shim':
			return {
				command: 'powershell.exe',
				args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', resolved.executablePath, ...args],
				shell: false,
			};
		case 'direct':
		default:
			return {
				command: resolved.executablePath,
				args: [...args],
				shell: false,
			};
	}
}

/**
 * Builds a complete child-process environment by layering `process.env` as the base,
 * caller-supplied overrides, and any launch-strategy variables required by {@link SpawnSpec.env}
 * (such as `ELECTRON_RUN_AS_NODE=1` when spawning unwrapped npm scripts via Electron's `process.execPath`).
 */
export function buildSpawnEnv(
	spawnSpec: SpawnSpec,
	...envOverrides: Array<NodeJS.ProcessEnv | undefined>
): NodeJS.ProcessEnv {
	const merged: NodeJS.ProcessEnv = { ...process.env };
	for (const override of envOverrides) {
		if (override) {
			Object.assign(merged, override);
		}
	}
	if (spawnSpec.env) {
		Object.assign(merged, spawnSpec.env);
	}
	return merged;
}

/**
 * Probes an external CLI binary by resolving its path and running `--version`
 * under a bounded timeout without invoking any LLM endpoint.
 */
export async function probeCommandVersion(
	command: string,
	versionArgs: readonly string[] = ['--version'],
	timeoutMs: number = DEFAULT_VERSION_TIMEOUT_MS,
	env: NodeJS.ProcessEnv = process.env
): Promise<CommandVersionProbeResult> {
	const lookupEnv: NodeJS.ProcessEnv = env === process.env ? process.env : { ...process.env, ...env };
	const resolved = await resolveExecutable(command, lookupEnv);
	if (!resolved) {
		return { error: `Executable "${command}" not found on PATH.` };
	}

	const spec = buildSpawnSpec(resolved, versionArgs);
	const spawnEnv = buildSpawnEnv(spec, env);
	return new Promise<CommandVersionProbeResult>((resolve) => {
		let stdout = '';
		let stderr = '';
		let settled = false;

		const finish = (result: CommandVersionProbeResult): void => {
			if (settled) {
				return;
			}
			settled = true;
			clearTimeout(timer);
			resolve(result);
		};

		const child = spawn(spec.command, spec.args, {
			shell: false,
			windowsHide: true,
			stdio: ['ignore', 'pipe', 'pipe'],
			env: spawnEnv,
		});

		const timer = setTimeout(() => {
			try {
				child.kill();
			} catch {
				// Ignore kill failure on already-exited process.
			}
			logger.warn(LOG_SCOPES.HARNESS, '[resolver] Command version probe timed out', () => ({
				command,
				executablePath: resolved.executablePath,
				timeoutMs,
			}));
			finish({
				executablePath: resolved.executablePath,
				error: `Timed out after ${timeoutMs}ms probing "${command}".`,
			});
		}, timeoutMs);

		child.stdout?.on('data', (chunk: Buffer) => {
			stdout += chunk.toString('utf8');
		});

		child.stderr?.on('data', (chunk: Buffer) => {
			stderr += chunk.toString('utf8');
		});

		child.on('error', (error: Error) => {
			logger.warn(LOG_SCOPES.HARNESS, '[resolver] Command version probe spawn failed', () => ({
				command,
				executablePath: resolved.executablePath,
				error: error.message,
			}));
			finish({
				executablePath: resolved.executablePath,
				error: error.message,
			});
		});

		child.on('close', (code) => {
			const combined = (stdout || stderr).trim();
			const firstLine = combined.split(/\r?\n/)[0]?.trim();
			if (code === 0) {
				logger.debug(LOG_SCOPES.HARNESS, '[resolver] Command version probe succeeded', () => ({
					command,
					executablePath: resolved.executablePath,
					version: firstLine || 'installed',
				}));
				finish({
					executablePath: resolved.executablePath,
					version: firstLine || 'installed',
				});
				return;
			}
			logger.debug(LOG_SCOPES.HARNESS, '[resolver] Command version probe exited non-zero', () => ({
				command,
				executablePath: resolved.executablePath,
				code,
				output: firstLine || undefined,
			}));
			finish({
				executablePath: resolved.executablePath,
				version: firstLine || undefined,
				error: firstLine || `Exited with code ${code ?? 'unknown'}.`,
			});
		});
	});
}
