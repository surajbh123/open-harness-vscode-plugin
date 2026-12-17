import * as http from 'http';
import type { HarnessDiagnosticsChannel } from '../harnessDiagnosticsChannel';

/** Conversation metadata record returned by Antigravity's `ConversationService`. */
export interface AntigravityConversationMetadata {
	id: string;
	title?: string;
	pinned?: boolean;
	starred?: boolean;
	archived?: boolean;
	tags?: string[];
}

/** Patchable metadata fields for `ConversationService/UpdateConversation`. */
export interface AntigravityConversationPatch {
	title?: string;
	pinned?: boolean;
	starred?: boolean;
	archived?: boolean;
	tags?: string[];
}

/** Configuration options for {@link AntigravityMetadataSync}. */
export interface AntigravityMetadataSyncOptions {
	address?: string;
	csrfToken?: string;
	timeoutMs?: number;
}

const DEFAULT_RPC_TIMEOUT_MS = 5_000;

/**
 * Optional Connect HTTP+JSON client for Antigravity's local Language Server
 * `product.v1.ConversationService` (`ANTIGRAVITY_LS_ADDRESS` + `ANTIGRAVITY_CSRF_TOKEN`).
 * Enables syncing `title`, `pinned`, `starred`, `archived`, and `tags` metadata
 * when Zolari runs inside an Antigravity IDE environment.
 */
export class AntigravityMetadataSync {
	private readonly address: string | undefined;
	private readonly csrfToken: string | undefined;
	private readonly timeoutMs: number;
	private readonly diagnostics?: HarnessDiagnosticsChannel;

	/** Creates a metadata sync client reading defaults from environment variables when omitted. */
	public constructor(
		diagnostics?: HarnessDiagnosticsChannel,
		options?: AntigravityMetadataSyncOptions
	) {
		this.diagnostics = diagnostics;
		this.address = options?.address ?? process.env.ANTIGRAVITY_LS_ADDRESS;
		this.csrfToken = options?.csrfToken ?? process.env.ANTIGRAVITY_CSRF_TOKEN;
		this.timeoutMs = options?.timeoutMs ?? DEFAULT_RPC_TIMEOUT_MS;
	}

	/** Returns `true` when both `ANTIGRAVITY_LS_ADDRESS` and `ANTIGRAVITY_CSRF_TOKEN` are configured. */
	public isAvailable(): boolean {
		return Boolean(this.address && this.csrfToken);
	}

	/** Lists workspace conversations from Antigravity's `ConversationService`. */
	public async listConversations(): Promise<AntigravityConversationMetadata[]> {
		if (!this.isAvailable()) {
			return [];
		}
		const res = await this.invokeConnect('ListConversations', {});
		const items = Array.isArray(res.conversations)
			? (res.conversations as Array<Record<string, unknown>>)
			: [];
		return items.map((item) => this.parseConversation(item)).filter((c) => c.id.length > 0);
	}

	/** Fetches metadata for a single Antigravity conversation ID. */
	public async getConversation(
		conversationId: string
	): Promise<AntigravityConversationMetadata | undefined> {
		if (!this.isAvailable()) {
			return undefined;
		}
		const res = await this.invokeConnect('GetConversation', {
			conversationId,
		});
		const record = (res.conversation ?? res) as Record<string, unknown>;
		const parsed = this.parseConversation(record);
		return parsed.id ? parsed : undefined;
	}

	/** Updates `title`, `pinned`, `starred`, `archived`, or `tags` on an Antigravity conversation. */
	public async updateConversation(
		conversationId: string,
		patch: AntigravityConversationPatch
	): Promise<boolean> {
		if (!this.isAvailable()) {
			return false;
		}
		await this.invokeConnect('UpdateConversation', {
			conversationId,
			...patch,
		});
		return true;
	}

	/** Deletes a conversation record via Antigravity's `ConversationService`. */
	public async deleteConversation(conversationId: string): Promise<boolean> {
		if (!this.isAvailable()) {
			return false;
		}
		await this.invokeConnect('DeleteConversation', {
			conversationId,
		});
		return true;
	}

	/** Sends a single Connect HTTP+JSON POST request to `product.v1.ConversationService/<method>`. */
	private invokeConnect(
		method: string,
		body: Record<string, unknown>
	): Promise<Record<string, unknown>> {
		const rawAddress = this.address;
		const token = this.csrfToken;
		if (!rawAddress || !token) {
			return Promise.reject(new Error('Antigravity Language Server credentials are not set.'));
		}

		const normalizedUrl = rawAddress.startsWith('http://') || rawAddress.startsWith('https://')
			? rawAddress
			: `http://${rawAddress}`;
		const url = new URL(`/product.v1.ConversationService/${method}`, normalizedUrl);
		const payload = JSON.stringify(body);

		return new Promise<Record<string, unknown>>((resolve, reject) => {
			const req = http.request(
				{
					hostname: url.hostname,
					port: url.port ? Number(url.port) : 80,
					path: url.pathname,
					method: 'POST',
					timeout: this.timeoutMs,
					headers: {
						'Content-Type': 'application/json',
						'Content-Length': Buffer.byteLength(payload),
						'Connect-Protocol-Version': '1',
						'X-Codeium-Csrf-Token': token,
					},
				},
				(res) => {
					let rawData = '';
					res.setEncoding('utf8');
					res.on('data', (chunk: string) => {
						rawData += chunk;
					});
					res.on('end', () => {
						const statusCode = res.statusCode ?? 500;
						if (statusCode < 200 || statusCode >= 300) {
							this.diagnostics?.warn(
								'antigravity-metadata',
								`ConversationService/${method} returned HTTP ${statusCode}`
							);
							reject(
								new Error(
									`ConversationService/${method} failed with HTTP ${statusCode}`
								)
							);
							return;
						}
						if (!rawData.trim()) {
							resolve({});
							return;
						}
						try {
							resolve(JSON.parse(rawData) as Record<string, unknown>);
						} catch (parseErr) {
							reject(parseErr);
						}
					});
				}
			);

			req.on('timeout', () => {
				req.destroy(new Error(`ConversationService/${method} timed out`));
			});
			req.on('error', (error) => {
				reject(error);
			});

			req.write(payload);
			req.end();
		});
	}

	/** Normalizes a raw Connect JSON conversation payload into {@link AntigravityConversationMetadata}. */
	private parseConversation(record: Record<string, unknown>): AntigravityConversationMetadata {
		const id =
			(typeof record.id === 'string' && record.id) ||
			(typeof record.conversationId === 'string' && record.conversationId) ||
			'';
		return {
			id,
			title: typeof record.title === 'string' ? record.title : undefined,
			pinned: typeof record.pinned === 'boolean' ? record.pinned : undefined,
			starred: typeof record.starred === 'boolean' ? record.starred : undefined,
			archived: typeof record.archived === 'boolean' ? record.archived : undefined,
			tags: Array.isArray(record.tags)
				? record.tags.filter((t): t is string => typeof t === 'string')
				: undefined,
		};
	}
}
