import * as crypto from 'crypto';
import * as vscode from 'vscode';
import { LOG_SCOPES } from '../../constants';
import { logger } from '../../utils/logger/logger';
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

/**
 * Zero-CLI fallback harness adapter powered by VS Code's built-in Language Model API
 * (`vscode.lm`). Enables immediate chat inside Zolari even when no external agent CLI
 * binary is installed on the machine.
 */
export class VsCodeLmAdapter implements IHarnessAdapter {
	public readonly id: HarnessId;
	public readonly displayName: string;
	public readonly protocol: HarnessProtocol = 'vscode-lm';

	private readonly config: ResolvedHarnessConfig;
	private readonly diagnostics: HarnessDiagnosticsChannel;
	private readonly eventEmitter = new vscode.EventEmitter<NormalizedHarnessEvent>();

	private availableModels: vscode.LanguageModelChat[] = [];
	private selectedModelId: string | undefined;
	private sessionId: string | undefined;
	private readonly history: vscode.LanguageModelChatMessage[] = [];
	private activeCts: vscode.CancellationTokenSource | undefined;

	/** Creates a VS Code Language Model adapter for the given resolved config. */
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

	/** Checks whether any `vscode.lm` chat models are registered in the current VS Code host. */
	public async probe(): Promise<HarnessProbeResult> {
		if (!vscode.lm || typeof vscode.lm.selectChatModels !== 'function') {
			return {
				id: this.id,
				displayName: this.displayName,
				protocol: this.protocol,
				status: 'missing',
				errorMessage: 'VS Code Language Model API (vscode.lm) is unavailable in this host.',
			};
		}

		try {
			const models = await vscode.lm.selectChatModels();
			if (models.length === 0) {
				return {
					id: this.id,
					displayName: this.displayName,
					protocol: this.protocol,
					status: 'unauthenticated',
					errorMessage:
						'No VS Code language models available. Sign in to GitHub Copilot or another LM provider.',
				};
			}
			return {
				id: this.id,
				displayName: this.displayName,
				protocol: this.protocol,
				status: 'available',
				version: `${models.length} model${models.length === 1 ? '' : 's'}`,
			};
		} catch (error) {
			return {
				id: this.id,
				displayName: this.displayName,
				protocol: this.protocol,
				status: 'error',
				errorMessage: error instanceof Error ? error.message : String(error),
			};
		}
	}

	/** Discovers available `vscode.lm` chat models and returns runtime capabilities. */
	public async connect(_options: HarnessConnectOptions): Promise<HarnessCapabilities> {
		if (!vscode.lm || typeof vscode.lm.selectChatModels !== 'function') {
			throw new Error('VS Code Language Model API (vscode.lm) is unavailable.');
		}

		this.availableModels = await vscode.lm.selectChatModels();
		if (this.availableModels.length === 0) {
			throw new Error(
				'No VS Code language models are available. Sign in to GitHub Copilot or install a Language Model provider.'
			);
		}

		const preferred = this.config.defaults.model;
		const matched = preferred
			? this.availableModels.find((m) => m.id === preferred || m.family === preferred)
			: undefined;
		this.selectedModelId = (matched ?? this.availableModels[0]).id;

		this.diagnostics.info(this.id, 'Connected to VS Code Language Model API', {
			modelCount: this.availableModels.length,
			selectedModelId: this.selectedModelId,
		});

		return createDefaultHarnessCapabilities({
			streamingText: true,
			midTurnCancel: true,
			dynamicModels: this.availableModels.length > 0,
			contextWindowUsage: true,
		});
	}

	/** Creates a fresh in-memory conversation session backed by `vscode.lm`. */
	public async startSession(config: HarnessSessionConfig): Promise<HarnessSessionInfo> {
		this.sessionId = `vscode-lm-${crypto.randomUUID()}`;
		this.history.length = 0;

		if (config.modelId) {
			const matched = this.availableModels.find((m) => m.id === config.modelId);
			if (matched) {
				this.selectedModelId = matched.id;
			}
		}

		const sessionInfo = this.buildSessionInfo();
		this.eventEmitter.fire({
			type: 'session.ready',
			harnessId: this.id,
			session: sessionInfo,
		});
		return sessionInfo;
	}

	/** Dynamically switches the active `vscode.lm` model for subsequent turns. */
	public async setSessionOption(
		_sessionId: string,
		key: 'model' | 'mode' | 'effort' | string,
		value: string | boolean
	): Promise<void> {
		if (key !== 'model' || typeof value !== 'string') {
			return;
		}
		const matched = this.availableModels.find((m) => m.id === value);
		if (!matched) {
			return;
		}
		this.selectedModelId = matched.id;
		this.eventEmitter.fire({
			type: 'session.ready',
			harnessId: this.id,
			session: this.buildSessionInfo(),
		});
	}

	/** Sends a user prompt wrapped with attached context to the selected `vscode.lm` model. */
	public async sendTurn(
		sessionId: string,
		input: NormalizedTurnInput
	): Promise<{ turnId: string }> {
		const model = this.resolveActiveModel();
		const turnId = `vslm-turn-${crypto.randomUUID()}`;
		const promptText = await translateToXmlEnvelope(input);

		this.history.push(vscode.LanguageModelChatMessage.User(promptText));
		logger.debug(LOG_SCOPES.HARNESS, `[${this.id}] Wire -> sendRequest`, () =>
			redactPayload({
				sessionId,
				turnId,
				modelId: model.id,
				historyLength: this.history.length,
				promptText,
			})
		);

		const cts = new vscode.CancellationTokenSource();
		this.activeCts = cts;

		this.eventEmitter.fire({
			type: 'turn.started',
			harnessId: this.id,
			sessionId,
			turnId,
		});

		void this.streamResponse(model, sessionId, turnId, promptText, cts);

		return { turnId };
	}

	/** Cancels the currently streaming `vscode.lm` request via its `CancellationTokenSource`. */
	public async cancelTurn(_sessionId: string, _turnId?: string): Promise<void> {
		if (this.activeCts) {
			this.activeCts.cancel();
		}
	}

	/** No-op interaction handler since `vscode.lm` runs read-only chat without tool approvals. */
	public async resolveInteraction(
		_requestId: string,
		_resolution: ApprovalResolution | UserQuestionResolution
	): Promise<void> {
		// No interactive tool approval prompts in vscode.lm fallback mode.
	}

	/** Cancels any active request and disposes event resources. */
	public async dispose(): Promise<void> {
		if (this.activeCts) {
			this.activeCts.cancel();
			this.activeCts.dispose();
			this.activeCts = undefined;
		}
		this.history.length = 0;
		this.eventEmitter.dispose();
	}

	/** Streams text fragments from `vscode.lm` and emits normalized deltas, token usage, and completion. */
	private async streamResponse(
		model: vscode.LanguageModelChat,
		sessionId: string,
		turnId: string,
		promptText: string,
		cts: vscode.CancellationTokenSource
	): Promise<void> {
		let fullText = '';
		try {
			const response = await model.sendRequest(this.history, {}, cts.token);
			for await (const chunk of response.text) {
				if (cts.token.isCancellationRequested) {
					break;
				}
				if (chunk.length > 0) {
					fullText += chunk;
					this.eventEmitter.fire({
						type: 'assistant.text.delta',
						harnessId: this.id,
						sessionId,
						turnId,
						delta: chunk,
					});
				}
			}
			logger.debug(LOG_SCOPES.HARNESS, `[${this.id}] Wire <- streamResponse`, () =>
				redactPayload({
					sessionId,
					turnId,
					modelId: model.id,
					cancelled: cts.token.isCancellationRequested,
					text: fullText,
				})
			);

			if (cts.token.isCancellationRequested) {
				if (fullText.length > 0) {
					this.history.push(vscode.LanguageModelChatMessage.Assistant(fullText));
				}
				this.eventEmitter.fire({
					type: 'turn.completed',
					harnessId: this.id,
					sessionId,
					turnId,
					status: 'cancelled',
					finalText: fullText,
				});
				return;
			}

			this.history.push(vscode.LanguageModelChatMessage.Assistant(fullText));

			const inputTokens = await this.safeCountTokens(model, promptText);
			const outputTokens = await this.safeCountTokens(model, fullText);
			const maxTokens = model.maxInputTokens;
			this.eventEmitter.fire({
				type: 'usage.updated',
				harnessId: this.id,
				sessionId,
				turnId,
				usage: {
					turnUsage: {
						inputTokens,
						cachedInputTokens: 0,
						outputTokens,
					},
					...(typeof maxTokens === 'number' && maxTokens > 0
						? {
								contextWindow: {
									used: Math.min(maxTokens, inputTokens + outputTokens),
									size: maxTokens,
								},
							}
						: {}),
				},
			});

			this.eventEmitter.fire({
				type: 'turn.completed',
				harnessId: this.id,
				sessionId,
				turnId,
				status: 'success',
				finalText: fullText,
			});
		} catch (error) {
			const cancelled =
				cts.token.isCancellationRequested || error instanceof vscode.CancellationError;
			this.eventEmitter.fire({
				type: 'turn.completed',
				harnessId: this.id,
				sessionId,
				turnId,
				status: cancelled ? 'cancelled' : 'error',
				finalText: fullText || undefined,
				error: cancelled
					? undefined
					: error instanceof Error
						? error.message
						: String(error),
			});
		} finally {
			if (this.activeCts === cts) {
				this.activeCts = undefined;
			}
			cts.dispose();
		}
	}

	/** Counts tokens via the VS Code LM model API with a safe 4-chars-per-token fallback. */
	private async safeCountTokens(
		model: vscode.LanguageModelChat,
		text: string
	): Promise<number> {
		if (!text) {
			return 0;
		}
		try {
			const count = await model.countTokens(text);
			if (typeof count === 'number' && Number.isFinite(count) && count >= 0) {
				return count;
			}
		} catch {
			// Fall back to deterministic char-length heuristic when countTokens is unavailable.
		}
		return Math.ceil(text.length / 4);
	}

	/** Returns the currently selected `vscode.lm` chat model or throws if none are available. */
	private resolveActiveModel(): vscode.LanguageModelChat {
		const model =
			this.availableModels.find((m) => m.id === this.selectedModelId) ??
			this.availableModels[0];
		if (!model) {
			throw new Error('No VS Code language model is currently connected.');
		}
		return model;
	}

	/** Builds a {@link HarnessSessionInfo} snapshot from discovered `vscode.lm` models. */
	private buildSessionInfo(): HarnessSessionInfo {
		const models: HarnessOptionChoice[] = this.availableModels.map((model) => ({
			id: model.id,
			label: model.name || model.id,
			description: `${model.vendor} · ${model.family}`,
		}));
		return {
			sessionId: this.sessionId ?? 'vscode-lm',
			models,
			currentModelId: this.selectedModelId,
		};
	}
}
