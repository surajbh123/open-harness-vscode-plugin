import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as http from 'http';
import * as path from 'path';
import * as vscode from 'vscode';
import type { BookmarkStore } from '../../stateStore/bookmarkStore';
import type { HarnessDiagnosticsChannel } from '../harnessDiagnosticsChannel';
import type { HarnessMcpServerConfig } from '../harnessTypes';

/** Configuration dependencies for {@link ZolariIdeMcpServer}. */
export interface ZolariIdeMcpServerDeps {
	bookmarkStore: BookmarkStore;
	diagnostics: HarnessDiagnosticsChannel;
	onBookmarksChanged?: () => void;
}

const MAX_BODY_BYTES = 1024 * 1024;
const MAX_DIAGNOSTICS_RETURNED = 100;

/** Static MCP tool schema definitions exposed by Zolari's local IDE HTTP MCP server. */
const ZOLARI_MCP_TOOLS = [
	{
		name: 'zolari_list_bookmarks',
		description:
			'List active Zolari code bookmarks in the current workspace, optionally filtered by categoryId or tag.',
		inputSchema: {
			type: 'object',
			properties: {
				categoryId: { type: 'string', description: 'Optional category ID filter.' },
				tag: { type: 'string', description: 'Optional tag filter (e.g. "#auth").' },
			},
		},
	},
	{
		name: 'zolari_get_bookmark',
		description:
			'Retrieve full code lines, file path, line range, tags, and note for a specific Zolari bookmark ID.',
		inputSchema: {
			type: 'object',
			required: ['bookmarkId'],
			properties: {
				bookmarkId: { type: 'string', description: 'ID of the Zolari bookmark.' },
			},
		},
	},
	{
		name: 'zolari_add_bookmark',
		description:
			'Create a new Zolari code bookmark for a file line range with an optional note.',
		inputSchema: {
			type: 'object',
			required: ['filePath', 'startLine', 'endLine'],
			properties: {
				filePath: {
					type: 'string',
					description: 'Absolute or workspace-relative file path.',
				},
				startLine: { type: 'integer', minimum: 1, description: '1-based start line.' },
				endLine: { type: 'integer', minimum: 1, description: '1-based end line.' },
				note: { type: 'string', description: 'Optional note attached to the bookmark.' },
				categoryId: { type: 'string', description: 'Optional destination category ID.' },
			},
		},
	},
	{
		name: 'zolari_get_diagnostics',
		description:
			'Read live VS Code language server diagnostics (errors, warnings, info) for the workspace or a specific file.',
		inputSchema: {
			type: 'object',
			properties: {
				filePath: {
					type: 'string',
					description: 'Optional absolute or relative path substring filter.',
				},
				severity: {
					type: 'string',
					enum: ['error', 'warning', 'information', 'hint'],
					description: 'Optional minimum/exact severity filter.',
				},
			},
		},
	},
];

/** Converts a VS Code {@link vscode.DiagnosticSeverity} enum value into a readable string. */
function formatSeverity(severity: vscode.DiagnosticSeverity): string {
	switch (severity) {
		case vscode.DiagnosticSeverity.Error:
			return 'error';
		case vscode.DiagnosticSeverity.Warning:
			return 'warning';
		case vscode.DiagnosticSeverity.Information:
			return 'information';
		case vscode.DiagnosticSeverity.Hint:
			return 'hint';
		default:
			return 'unknown';
	}
}

/**
 * Local `127.0.0.1` HTTP JSON-RPC 2.0 MCP server auto-injected into connected
 * agent harnesses (`mcpServers` HTTP transport, cross-platform without `nc`).
 * Exposes `zolari_list_bookmarks`, `zolari_get_bookmark`, `zolari_add_bookmark`,
 * and `zolari_get_diagnostics` protected by a per-session random Bearer token.
 */
export class ZolariIdeMcpServer implements vscode.Disposable {
	private readonly deps: ZolariIdeMcpServerDeps;
	private readonly authToken: string;
	private server: http.Server | undefined;
	private port: number | undefined;

	/** Creates a local Zolari IDE MCP server bound to the given bookmark store and diagnostics. */
	public constructor(deps: ZolariIdeMcpServerDeps) {
		this.deps = deps;
		this.authToken = crypto.randomBytes(24).toString('hex');
	}

	/** Starts listening on `127.0.0.1` with an OS-assigned ephemeral port and returns the config. */
	public async start(): Promise<HarnessMcpServerConfig> {
		if (this.server && this.port !== undefined) {
			return this.buildConfig(this.port);
		}

		const server = http.createServer((req, res) => {
			void this.handleHttpRequest(req, res);
		});

		await new Promise<void>((resolve, reject) => {
			server.once('error', reject);
			server.listen(0, '127.0.0.1', () => {
				server.off('error', reject);
				resolve();
			});
		});

		const address = server.address();
		if (!address || typeof address === 'string') {
			server.close();
			throw new Error('Failed to resolve ephemeral port for Zolari IDE MCP server.');
		}

		this.server = server;
		this.port = address.port;
		this.deps.diagnostics.info('mcp', 'Started Zolari IDE HTTP MCP server', {
			url: `http://127.0.0.1:${this.port}/mcp`,
		});
		return this.buildConfig(this.port);
	}

	/** Returns the active {@link HarnessMcpServerConfig} when the server is running. */
	public getMcpServerConfig(): HarnessMcpServerConfig | undefined {
		if (this.port === undefined) {
			return undefined;
		}
		return this.buildConfig(this.port);
	}

	/** Stops the local HTTP server and releases its socket. */
	public async stop(): Promise<void> {
		if (!this.server) {
			return;
		}
		const srv = this.server;
		this.server = undefined;
		this.port = undefined;
		await new Promise<void>((resolve) => {
			srv.close(() => resolve());
		});
	}

	/** Disposes the HTTP MCP server on extension deactivation. */
	public dispose(): void {
		void this.stop();
	}

	/** Builds the HTTP {@link HarnessMcpServerConfig} injected into connected harnesses. */
	private buildConfig(port: number): HarnessMcpServerConfig {
		return {
			name: 'zolari-ide',
			type: 'http',
			url: `http://127.0.0.1:${port}/mcp`,
			headers: {
				Authorization: `Bearer ${this.authToken}`,
			},
		};
	}

	/** Validates Bearer auth, parses JSON-RPC 2.0 body, and dispatches MCP methods. */
	private async handleHttpRequest(
		req: http.IncomingMessage,
		res: http.ServerResponse
	): Promise<void> {
		if (req.url !== '/mcp') {
			res.writeHead(404, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify({ error: 'Not Found' }));
			return;
		}

		const authHeader = req.headers.authorization;
		if (authHeader !== `Bearer ${this.authToken}`) {
			res.writeHead(401, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify({ error: 'Unauthorized' }));
			return;
		}

		if (req.method !== 'POST') {
			res.writeHead(405, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify({ error: 'Method Not Allowed' }));
			return;
		}

		let rawBody: string;
		try {
			rawBody = await this.readBody(req);
		} catch (error) {
			res.writeHead(413, { 'Content-Type': 'application/json' });
			res.end(
				JSON.stringify({
					error: error instanceof Error ? error.message : 'Request body too large',
				})
			);
			return;
		}

		let parsed: Record<string, unknown>;
		try {
			parsed = JSON.parse(rawBody) as Record<string, unknown>;
		} catch {
			this.sendJsonRpc(res, null, undefined, { code: -32700, message: 'Parse error' });
			return;
		}

		const id = parsed.id as string | number | null | undefined;
		const method = typeof parsed.method === 'string' ? parsed.method : '';
		const params = (parsed.params ?? {}) as Record<string, unknown>;

		// Fire-and-forget JSON-RPC notifications (no `id`) receive HTTP 204.
		if (id === undefined) {
			res.writeHead(204);
			res.end();
			return;
		}

		try {
			if (method === 'initialize') {
				this.sendJsonRpc(res, id, {
					protocolVersion: '2024-11-05',
					serverInfo: {
						name: 'zolari-ide-mcp',
						version: '0.1.0',
					},
					capabilities: {
						tools: {},
					},
				});
				return;
			}

			if (method === 'tools/list') {
				this.sendJsonRpc(res, id, {
					tools: ZOLARI_MCP_TOOLS,
				});
				return;
			}

			if (method === 'tools/call') {
				const toolName = typeof params.name === 'string' ? params.name : '';
				const args = (params.arguments ?? {}) as Record<string, unknown>;
				const toolResult = await this.executeTool(toolName, args);
				this.sendJsonRpc(res, id, {
					content: [{ type: 'text', text: JSON.stringify(toolResult, null, 2) }],
				});
				return;
			}

			this.sendJsonRpc(res, id, undefined, {
				code: -32601,
				message: `Method not found: ${method}`,
			});
		} catch (error) {
			this.sendJsonRpc(res, id, undefined, {
				code: -32000,
				message: error instanceof Error ? error.message : String(error),
			});
		}
	}

	/** Executes one of Zolari's four IDE MCP tools against `BookmarkStore` or VS Code diagnostics. */
	private async executeTool(
		toolName: string,
		args: Record<string, unknown>
	): Promise<unknown> {
		switch (toolName) {
			case 'zolari_list_bookmarks': {
				const snapshot = this.deps.bookmarkStore.getSnapshot();
				const categoryFilter =
					typeof args.categoryId === 'string' ? args.categoryId : undefined;
				const tagFilter =
					typeof args.tag === 'string' ? args.tag.toLowerCase() : undefined;

				const filtered = snapshot.bookmarks.filter((b) => {
					if (categoryFilter && b.categoryId !== categoryFilter) {
						return false;
					}
					if (
						tagFilter &&
						!b.tags.some((t) => t.toLowerCase() === tagFilter || t.toLowerCase() === `#${tagFilter}`)
					) {
						return false;
					}
					return true;
				});

				return {
					total: filtered.length,
					categories: snapshot.categories,
					bookmarks: filtered.map((b) => ({
						id: b.id,
						fileName: b.fileName,
						startLine: b.startLine,
						endLine: b.endLine,
						categoryId: b.categoryId,
						tags: b.tags,
						note: b.note,
						createdAt: b.createdAt,
					})),
				};
			}

			case 'zolari_get_bookmark': {
				const bookmarkId = typeof args.bookmarkId === 'string' ? args.bookmarkId : '';
				const snapshot = this.deps.bookmarkStore.getSnapshot();
				const found = snapshot.bookmarks.find((b) => b.id === bookmarkId);
				if (!found) {
					return { error: `Bookmark "${bookmarkId}" not found.` };
				}
				return found;
			}

			case 'zolari_add_bookmark': {
				const rawFilePath = typeof args.filePath === 'string' ? args.filePath : '';
				const startLine = Math.max(1, Number(args.startLine ?? 1));
				const endLine = Math.max(startLine, Number(args.endLine ?? startLine));
				const note = typeof args.note === 'string' ? args.note : '';
				const categoryId =
					typeof args.categoryId === 'string' ? args.categoryId : undefined;

				const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
				const resolvedPath =
					!path.isAbsolute(rawFilePath) && workspaceRoot
						? path.resolve(workspaceRoot, rawFilePath)
						: rawFilePath;

				let lines: string[] = [];
				try {
					const content = await fs.readFile(resolvedPath, 'utf8');
					const allLines = content.split(/\r?\n/);
					lines = allLines.slice(startLine - 1, endLine);
				} catch {
					lines = [];
				}

				const bookmarkId = crypto.randomUUID();
				const totalCount = this.deps.bookmarkStore.addBookmarks(
					[
						{
							id: bookmarkId,
							fileName: resolvedPath,
							startLine,
							endLine,
							lines,
							note,
						},
					],
					categoryId
				);
				this.deps.onBookmarksChanged?.();
				return {
					created: true,
					bookmarkId,
					fileName: resolvedPath,
					startLine,
					endLine,
					totalBookmarks: totalCount,
				};
			}

			case 'zolari_get_diagnostics': {
				const fileFilter =
					typeof args.filePath === 'string'
						? args.filePath.replace(/\\/g, '/').toLowerCase()
						: undefined;
				const severityFilter =
					typeof args.severity === 'string' ? args.severity.toLowerCase() : undefined;

				const entries: Array<{
					filePath: string;
					line: number;
					column: number;
					severity: string;
					source?: string;
					message: string;
				}> = [];

				for (const [uri, diagnostics] of vscode.languages.getDiagnostics()) {
					const normalizedPath = uri.fsPath.replace(/\\/g, '/').toLowerCase();
					if (fileFilter && !normalizedPath.includes(fileFilter)) {
						continue;
					}
					for (const diag of diagnostics) {
						const sev = formatSeverity(diag.severity);
						if (severityFilter && sev !== severityFilter) {
							continue;
						}
						entries.push({
							filePath: uri.fsPath,
							line: diag.range.start.line + 1,
							column: diag.range.start.character + 1,
							severity: sev,
							source: diag.source,
							message: diag.message,
						});
						if (entries.length >= MAX_DIAGNOSTICS_RETURNED) {
							break;
						}
					}
					if (entries.length >= MAX_DIAGNOSTICS_RETURNED) {
						break;
					}
				}

				return {
					count: entries.length,
					truncated: entries.length >= MAX_DIAGNOSTICS_RETURNED,
					diagnostics: entries,
				};
			}

			default:
				throw new Error(`Unknown Zolari MCP tool: ${toolName}`);
		}
	}

	/** Reads a bounded UTF-8 HTTP request body up to `MAX_BODY_BYTES`. */
	private readBody(req: http.IncomingMessage): Promise<string> {
		return new Promise<string>((resolve, reject) => {
			let totalBytes = 0;
			const chunks: Buffer[] = [];
			req.on('data', (chunk: Buffer) => {
				totalBytes += chunk.length;
				if (totalBytes > MAX_BODY_BYTES) {
					reject(new Error('MCP request body exceeds 1 MB limit.'));
					req.destroy();
					return;
				}
				chunks.push(chunk);
			});
			req.on('end', () => {
				resolve(Buffer.concat(chunks).toString('utf8'));
			});
			req.on('error', reject);
		});
	}

	/** Writes a JSON-RPC 2.0 response envelope over HTTP. */
	private sendJsonRpc(
		res: http.ServerResponse,
		id: string | number | null,
		result?: unknown,
		error?: { code: number; message: string }
	): void {
		const envelope: Record<string, unknown> = {
			jsonrpc: '2.0',
			id,
		};
		if (error) {
			envelope.error = error;
		} else {
			envelope.result = result;
		}
		res.writeHead(200, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify(envelope));
	}
}
