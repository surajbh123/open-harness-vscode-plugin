import * as path from 'path';
import * as vscode from 'vscode';
import { LOG_SCOPES } from '../../../constants';
import { logger } from '../../../utils/logger/logger';

/** Input fields inspected synchronously to extract candidate file paths from any harness tool call. */
export interface ToolLocationCandidateInput {
	kind?: 'read' | 'edit' | 'command' | 'search' | 'mcp' | 'subagent' | 'other';
	locations?: readonly { path: string; line?: number }[];
	input?: unknown;
	title?: string;
}

/** Canonical tool location carrying optional host-verified disk status and workspace-relative display path. */
export interface VerifiedToolLocation {
	path: string;
	line?: number;
	displayPath?: string;
	verified?: boolean;
}

interface CachedVerificationResult {
	resolvedPath: string;
	displayPath: string;
	verified: boolean;
}

const MAX_CACHE_ENTRIES = 500;
const MAX_INPUT_DEPTH = 4;
const PATH_KEYS = [
	'file_path',
	'filePath',
	'Path',
	'path',
	'target_file',
	'targetFile',
	'uri',
	'filename',
	'file',
] as const;
const NESTED_CONTAINER_KEYS = [
	'args',
	'arguments',
	'readToolCall',
	'editToolCall',
	'params',
	'input',
] as const;
const LINE_KEYS = ['StartLine', 'start_line', 'startLine', 'offset', 'line', 'lineNumber'] as const;

const READ_TITLE_PREFIX_RE =
	/^(?:reading|viewing|read\s+file|view\s+file|open\s+file|read|view|file|open)\s+/i;
const VSCODE_FILE_URI_RE = /^vscode(?:-insiders)?:\/\/file(\/.*)$/i;
const COLON_LINE_SUFFIX_RE = /^(.+?):(\d+)(?:-\d+|:\d+)?$/;
const GLOB_SPECIAL_RE = /[*?[\]{}]/g;
const SHELL_NOISE_RE = /[|;&<>`"'\r\n]/;

/** Safely decodes percent-encoded URI segments without throwing on malformed input. */
function safeDecodeUri(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

/** Normalizes slashes to forward slashes and strips leading `./` for consistent display and suffix matching. */
function toForwardSlashPath(rawPath: string): string {
	return rawPath.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/');
}

/** Decodes `file:///` or `vscode://file/` URIs and extracts an optional trailing `:line` suffix. */
function decodeRawLocationPath(raw: string): { path: string; line?: number } | null {
	let working = raw.trim().replace(/^["'`]+|["'`]+$/g, '').trim();
	if (!working) {
		return null;
	}

	let line: number | undefined;
	const hashIdx = working.indexOf('#');
	if (hashIdx !== -1) {
		const fragment = working.slice(hashIdx + 1).trim();
		const lineMatch = /^L?(\d+)/i.exec(fragment);
		if (lineMatch) {
			const parsed = Number.parseInt(lineMatch[1], 10);
			if (Number.isFinite(parsed) && parsed >= 1) {
				line = parsed;
			}
		}
		working = working.slice(0, hashIdx);
	}

	const queryIdx = working.indexOf('?');
	if (queryIdx !== -1) {
		working = working.slice(0, queryIdx);
	}

	const vscodeMatch = VSCODE_FILE_URI_RE.exec(working);
	if (vscodeMatch) {
		const decoded = safeDecodeUri(vscodeMatch[1]);
		working = /^\/[a-zA-Z]:[\\/]/.test(decoded) ? decoded.slice(1) : decoded;
	} else if (/^file:\/\//i.test(working)) {
		const withoutScheme = working.slice('file://'.length);
		if (withoutScheme.startsWith('/')) {
			const decoded = safeDecodeUri(withoutScheme);
			working = /^\/[a-zA-Z]:[\\/]/.test(decoded) ? decoded.slice(1) : decoded;
		} else {
			working = `//${safeDecodeUri(withoutScheme)}`;
		}
	} else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(working) && !/^[a-zA-Z]:[\\/]/.test(working)) {
		return null;
	}

	if (line === undefined) {
		const colonMatch = COLON_LINE_SUFFIX_RE.exec(working);
		if (colonMatch && colonMatch[1] && !/^[a-zA-Z]$/.test(colonMatch[1])) {
			const parsed = Number.parseInt(colonMatch[2], 10);
			if (Number.isFinite(parsed) && parsed >= 1) {
				working = colonMatch[1];
				line = parsed;
			}
		}
	}

	return working ? { path: working, ...(line !== undefined ? { line } : {}) } : null;
}

/** Computes a clean workspace-relative slash path when `filePath` resides inside an open workspace folder. */
function computeWorkspaceDisplayPath(filePath: string): string {
	const folders = vscode.workspace.workspaceFolders ?? [];
	if (path.isAbsolute(filePath) && folders.length > 0) {
		const uri = vscode.Uri.file(filePath);
		const relative = vscode.workspace.asRelativePath(uri, false);
		if (relative && relative !== filePath) {
			return toForwardSlashPath(relative);
		}
	}
	return toForwardSlashPath(filePath);
}

/** Recursively extracts candidate file paths and optional 1-based line numbers from heterogeneous tool `input` objects. */
function extractFromStructuredInput(
	input: unknown,
	depth = 0
): Array<{ path: string; line?: number }> {
	if (!input || typeof input !== 'object' || depth > MAX_INPUT_DEPTH) {
		return [];
	}

	if (Array.isArray(input)) {
		const results: Array<{ path: string; line?: number }> = [];
		for (const item of input) {
			results.push(...extractFromStructuredInput(item, depth + 1));
		}
		return results;
	}

	const rec = input as Record<string, unknown>;
	let extractedLine: number | undefined;
	for (const lineKey of LINE_KEYS) {
		const val = rec[lineKey];
		if (typeof val === 'number' && Number.isFinite(val) && val >= 1) {
			extractedLine = Math.floor(val);
			break;
		}
	}

	const found: Array<{ path: string; line?: number }> = [];
	for (const pathKey of PATH_KEYS) {
		const val = rec[pathKey];
		if (typeof val === 'string' && val.trim().length > 0) {
			const decoded = decodeRawLocationPath(val);
			if (decoded) {
				found.push({
					path: decoded.path,
					...(decoded.line ?? extractedLine
						? { line: decoded.line ?? extractedLine }
						: {}),
				});
			}
		}
	}

	if (found.length > 0) {
		return found;
	}

	for (const containerKey of NESTED_CONTAINER_KEYS) {
		if (rec[containerKey] && typeof rec[containerKey] === 'object') {
			const nested = extractFromStructuredInput(rec[containerKey], depth + 1);
			if (nested.length > 0) {
				return nested;
			}
		}
	}

	return [];
}

/**
 * Synchronously extracts candidate file locations from any harness tool call payload
 * (`locations`, structured `input`, or stripped `title`) so the webview can render filenames
 * immediately with zero streaming latency.
 */
export function extractRawToolLocationsSync(
	params: ToolLocationCandidateInput
): VerifiedToolLocation[] {
	const rawCandidates: Array<{ path: string; line?: number }> = [];

	if (params.locations && params.locations.length > 0) {
		for (const loc of params.locations) {
			const decoded = decodeRawLocationPath(loc.path);
			if (decoded) {
				rawCandidates.push({
					path: decoded.path,
					...(loc.line ?? decoded.line ? { line: loc.line ?? decoded.line } : {}),
				});
			}
		}
	}

	const allowHeuristicFallback = params.kind === 'read' || params.kind === 'edit';

	if (rawCandidates.length === 0 && allowHeuristicFallback && params.input !== undefined) {
		rawCandidates.push(...extractFromStructuredInput(params.input));
	}

	if (rawCandidates.length === 0 && allowHeuristicFallback && params.title) {
		const stripped = params.title
			.trim()
			.replace(READ_TITLE_PREFIX_RE, '')
			.replace(/^["'`]+|["'`]+$/g, '')
			.trim();
		if (stripped && !SHELL_NOISE_RE.test(stripped)) {
			const decoded = decodeRawLocationPath(stripped);
			if (
				decoded &&
				(decoded.path.includes('/') ||
					decoded.path.includes('\\') ||
					/\.[A-Za-z0-9_-]{1,12}$/.test(decoded.path))
			) {
				rawCandidates.push(decoded);
			}
		}
	}

	const deduped: VerifiedToolLocation[] = [];
	const seen = new Set<string>();
	for (const candidate of rawCandidates) {
		const key = `${toForwardSlashPath(candidate.path).toLowerCase()}::${candidate.line ?? ''}`;
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		deduped.push({
			path: candidate.path,
			...(candidate.line !== undefined ? { line: candidate.line } : {}),
			displayPath: computeWorkspaceDisplayPath(candidate.path),
		});
	}

	return deduped;
}

/** Checks whether a filesystem URI exists on disk as a non-directory file via `vscode.workspace.fs.stat`. */
async function statFileExists(uri: vscode.Uri): Promise<boolean> {
	try {
		const stat = await vscode.workspace.fs.stat(uri);
		return (stat.type & vscode.FileType.Directory) === 0;
	} catch {
		return false;
	}
}

/**
 * Asynchronously verifies extracted tool file locations against disk and open VS Code
 * workspace folders using a multi-stage fallback waterfall with bounded in-memory caching
 * and concurrent lookup deduplication.
 *
 * @example
 * const verifier = new ToolLocationVerifier();
 * const verified = await verifier.verifyLocations(rawLocations, sessionCwd);
 */
export class ToolLocationVerifier {
	private readonly cache = new Map<string, CachedVerificationResult>();
	private readonly inFlight = new Map<string, Promise<CachedVerificationResult>>();

	/** Clears all cached verification entries and in-flight lookup promises. */
	public clear(): void {
		this.cache.clear();
		this.inFlight.clear();
	}

	/** Verifies all candidate locations in parallel and returns canonicalized, display-ready locations. */
	public async verifyLocations(
		rawLocations: readonly VerifiedToolLocation[],
		sessionCwd?: string
	): Promise<VerifiedToolLocation[]> {
		if (rawLocations.length === 0) {
			return [];
		}
		return Promise.all(
			rawLocations.map(async (loc) => {
				const resolved = await this.verifySinglePath(loc.path, sessionCwd);
				return {
					path: resolved.resolvedPath,
					...(loc.line !== undefined ? { line: loc.line } : {}),
					displayPath: resolved.displayPath,
					verified: resolved.verified,
				};
			})
		);
	}

	/** Resolves and caches a single candidate path while deduplicating concurrent requests. */
	private verifySinglePath(
		candidatePath: string,
		sessionCwd?: string
	): Promise<CachedVerificationResult> {
		const cacheKey = `${sessionCwd ?? ''}::${toForwardSlashPath(candidatePath).toLowerCase()}`;
		const cached = this.cache.get(cacheKey);
		if (cached) {
			return Promise.resolve(cached);
		}
		const pending = this.inFlight.get(cacheKey);
		if (pending) {
			return pending;
		}

		const promise = this.resolveWithFallbacks(candidatePath, sessionCwd)
			.then((result) => {
				if (this.cache.size >= MAX_CACHE_ENTRIES) {
					const oldestKey = this.cache.keys().next().value;
					if (oldestKey !== undefined) {
						this.cache.delete(oldestKey);
					}
				}
				this.cache.set(cacheKey, result);
				return result;
			})
			.finally(() => {
				this.inFlight.delete(cacheKey);
			});

		this.inFlight.set(cacheKey, promise);
		return promise;
	}

	/**
	 * Executes the 4-stage async location fallback waterfall:
	 * 1. Direct `stat` for absolute paths
	 * 2. Relative join against `sessionCwd` and `vscode.workspace.workspaceFolders` + `stat`
	 * 3. Unique suffix / basename lookup via `vscode.workspace.findFiles`
	 * 4. Graceful unverified fallback preserving the clean filename/path
	 */
	private async resolveWithFallbacks(
		candidatePath: string,
		sessionCwd?: string
	): Promise<CachedVerificationResult> {
		const normalized = toForwardSlashPath(candidatePath);

		// Fallback 1: Direct disk check for absolute paths.
		if (path.isAbsolute(candidatePath)) {
			const directUri = vscode.Uri.file(candidatePath);
			if (await statFileExists(directUri)) {
				return {
					resolvedPath: directUri.fsPath,
					displayPath: computeWorkspaceDisplayPath(directUri.fsPath),
					verified: true,
				};
			}
		}

		// Fallback 2: Resolve relative path against session CWD and open workspace roots.
		const roots: string[] = [];
		const seenRoots = new Set<string>();
		const pushRoot = (dir?: string): void => {
			if (!dir) {
				return;
			}
			const key = toForwardSlashPath(dir).toLowerCase();
			if (!seenRoots.has(key)) {
				seenRoots.add(key);
				roots.push(dir);
			}
		};
		pushRoot(sessionCwd);
		for (const folder of vscode.workspace.workspaceFolders ?? []) {
			pushRoot(folder.uri.fsPath);
		}

		if (!path.isAbsolute(candidatePath)) {
			for (const root of roots) {
				const joined = path.resolve(root, candidatePath);
				const uri = vscode.Uri.file(joined);
				if (await statFileExists(uri)) {
					return {
						resolvedPath: uri.fsPath,
						displayPath: computeWorkspaceDisplayPath(uri.fsPath),
						verified: true,
					};
				}
			}
		}

		// Fallback 3: Unique suffix / basename match across open workspace folders.
		const baseName = path.posix.basename(normalized);
		if (baseName && baseName !== '.' && baseName !== '..') {
			try {
				const escapedBase = baseName.replace(GLOB_SPECIAL_RE, '\\$&');
				const matches = await vscode.workspace.findFiles(
					`**/${escapedBase}`,
					'**/node_modules/**',
					10
				);
				if (matches.length > 0) {
					const suffixLower = normalized.toLowerCase();
					const filtered =
						normalized.includes('/')
							? matches.filter((uri) => {
									const uriSlash = toForwardSlashPath(uri.fsPath).toLowerCase();
									return (
										uriSlash === suffixLower ||
										uriSlash.endsWith(`/${suffixLower}`)
									);
								})
							: matches;

					if (filtered.length === 1) {
						const matchUri = filtered[0];
						logger.debug(
							LOG_SCOPES.SIDE_PANEL,
							'Resolved tool location via workspace fallback',
							() => ({
								candidatePath,
								resolvedPath: matchUri.fsPath,
							})
						);
						return {
							resolvedPath: matchUri.fsPath,
							displayPath: computeWorkspaceDisplayPath(matchUri.fsPath),
							verified: true,
						};
					}
				}
			} catch (error) {
				logger.debug(
					LOG_SCOPES.SIDE_PANEL,
					'Workspace fallback search failed for tool location',
					() => ({
						candidatePath,
						error,
					})
				);
			}
		}

		// Fallback 4: Unverified graceful result.
		return {
			resolvedPath: candidatePath,
			displayPath: computeWorkspaceDisplayPath(candidatePath),
			verified: false,
		};
	}
}
