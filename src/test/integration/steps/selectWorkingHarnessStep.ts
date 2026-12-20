import * as assert from 'assert';
import type { PromptOptionValue } from '../../../stateStore/messageStore';
import type {
	HarnessOptionChoiceView,
	HarnessStateSnapshot,
} from '../../../ui/sidePanel/components/promptInput/config';
import type { IntegrationTestContext, WorkingHarnessSelection } from '../harness/testContext';
import type { AnyHostToWebviewMessage } from '../harness/webviewBridge';

const CONNECT_TIMEOUT_MS = 45_000;
const OPTION_TIMEOUT_MS = 20_000;
const PROBE_TURN_TIMEOUT_MS = 90_000;

/** Options controlling Step 6 harness selection and health verification. */
export interface SelectWorkingHarnessOptions {
	/** Optional preferred harness ID to try before other available harnesses. */
	preferredHarnessId?: string;
	/** Optional preferred model ID to select when advertised by a harness. */
	preferredModelId?: string;
	/** When `true` (default), sends a lightweight probe prompt to confirm the harness responds. */
	verifyWithProbePrompt?: boolean;
}

/** Chooses a model from advertised choices, honoring `preferredModelId` when available. */
function chooseModel(
	models: readonly HarnessOptionChoiceView[],
	preferredModelId?: string
): HarnessOptionChoiceView | undefined {
	if (models.length === 0) {
		return undefined;
	}
	if (preferredModelId) {
		const exact = models.find(
			(m) => m.id.toLowerCase() === preferredModelId.toLowerCase()
		);
		if (exact) {
			return exact;
		}
		const partial = models.find((m) =>
			m.id.toLowerCase().includes(preferredModelId.toLowerCase()) ||
			m.label.toLowerCase().includes(preferredModelId.toLowerCase())
		);
		if (partial) {
			return partial;
		}
	}
	return models[0];
}

/**
 * Step 6: Chooses an available harness, selects a model, and verifies the harness
 * is working (both `connectionState === 'ready'` and a lightweight probe turn).
 * Automatically falls back to the next available harness if a candidate fails.
 */
export async function runSelectWorkingHarnessStep(
	ctx: IntegrationTestContext,
	options: SelectWorkingHarnessOptions = {}
): Promise<WorkingHarnessSelection> {
	const startedAt = Date.now();
	const preferredHarnessId = options.preferredHarnessId ?? ctx.properties.preferredHarness;
	const preferredModelId = options.preferredModelId ?? ctx.properties.preferredModel;
	const verifyWithProbePrompt = options.verifyWithProbePrompt ?? true;

	ctx.logger.stepStart(6, 'Choose harness, select model, and verify harness is working', {
		preferredHarnessId: preferredHarnessId ?? null,
		preferredModelId: preferredModelId ?? null,
		verifyWithProbePrompt,
	});

	const snapshot = ctx.state.initialHarnessSnapshot;
	assert.ok(
		snapshot,
		'Expected initialHarnessSnapshot from Step 1 before running Step 6.'
	);

	const available = snapshot.availableHarnesses.filter((h) => h.status === 'available');
	assert.ok(
		available.length > 0,
		'No available agent harnesses were discovered on this machine.'
	);

	// Order candidates with preferredHarnessId first (if present and available).
	const orderedCandidates = [...available].sort((a, b) => {
		if (preferredHarnessId) {
			if (a.id.toLowerCase() === preferredHarnessId.toLowerCase()) {
				return -1;
			}
			if (b.id.toLowerCase() === preferredHarnessId.toLowerCase()) {
				return 1;
			}
		}
		return 0;
	});

	// Preserve any Step 4 chat selections so the lightweight health probe does not consume them.
	const savedChatChunks = [...ctx.sidePanelProvider.getChatSelectionStore().getChunks()];
	const failures: Array<{ harnessId: string; reason: string }> = [];

	try {
		for (const candidate of orderedCandidates) {
			const harnessId = candidate.id;
			ctx.logger.info('Step 6', `Trying harness '${harnessId}' (${candidate.displayName})`, {
				version: candidate.version ?? null,
			});

			let state: HarnessStateSnapshot;
			try {
				const selectCursor = ctx.bridge.mark();
				ctx.bridge.sendToHost({ type: 'selectHarness', harnessId });
				state = await ctx.bridge.waitForMessage(
					(msg): msg is Extract<AnyHostToWebviewMessage, { type: 'syncHarnessState' }> =>
						msg.type === 'syncHarnessState' &&
						msg.activeHarnessId === harnessId &&
						msg.connectionState !== 'connecting',
					CONNECT_TIMEOUT_MS,
					selectCursor,
					`selectHarness(${harnessId}) ready state`
				);
			} catch (error) {
				const reason = error instanceof Error ? error.message : String(error);
				ctx.logger.warn('Step 6', `Harness '${harnessId}' failed during connect; trying next`, {
					reason,
				});
				failures.push({ harnessId, reason });
				continue;
			}

			if (state.connectionState !== 'ready') {
				const reason = state.errorMessage ?? `connectionState=${state.connectionState}`;
				ctx.logger.warn('Step 6', `Harness '${harnessId}' is not ready; trying next`, {
					connectionState: state.connectionState,
					errorMessage: state.errorMessage ?? null,
				});
				failures.push({ harnessId, reason });
				continue;
			}

			// Select model if the harness advertises models.
			let chosenModelId = state.currentModelId;
			const targetModel = chooseModel(state.models, preferredModelId);
			if (targetModel && targetModel.id !== state.currentModelId) {
				try {
					const modelCursor = ctx.bridge.mark();
					ctx.bridge.sendToHost({
						type: 'setHarnessOption',
						key: 'model',
						value: targetModel.id,
					});
					const modelState = await ctx.bridge.waitForMessage(
						(msg): msg is Extract<AnyHostToWebviewMessage, { type: 'syncHarnessState' }> =>
							msg.type === 'syncHarnessState' &&
							(msg.currentModelId === targetModel.id || Boolean(msg.errorMessage)),
						OPTION_TIMEOUT_MS,
						modelCursor,
						`setHarnessOption(model=${targetModel.id}) on ${harnessId}`
					);

					if (modelState.errorMessage || modelState.currentModelId !== targetModel.id) {
						ctx.logger.warn(
							'Step 6',
							`Model '${targetModel.id}' rejected on '${harnessId}'; keeping default '${state.currentModelId ?? 'n/a'}'`,
							{ errorMessage: modelState.errorMessage ?? null }
						);
					} else {
						state = modelState;
						chosenModelId = targetModel.id;
						ctx.logger.info('Step 6', `Selected model '${chosenModelId}' on '${harnessId}'`, {
							label: targetModel.label,
						});
					}
				} catch (error) {
					ctx.logger.warn(
						'Step 6',
						`Timed out setting model '${targetModel.id}' on '${harnessId}'; keeping default`,
						{ error: error instanceof Error ? error.message : String(error) }
					);
				}
			} else if (targetModel) {
				chosenModelId = targetModel.id;
				ctx.logger.info('Step 6', `Model '${chosenModelId}' already active on '${harnessId}'`);
			} else {
				ctx.logger.info('Step 6', `Harness '${harnessId}' advertises no explicit model list`);
			}

			// Probe the harness with a lightweight prompt to ensure it actually responds cleanly.
			let probePreview: string | undefined;
			if (verifyWithProbePrompt) {
				// Temporarily clear pending context so the health probe stays minimal.
				ctx.sidePanelProvider.getContextStore().clearItems();
				ctx.sidePanelProvider.getChatSelectionStore().clearChunks();

				const probePrompt = 'Reply with OK';
				const selectedOptions: Record<string, PromptOptionValue> = {
					agent: harnessId,
					...(state.currentModeId ? { default: state.currentModeId } : {}),
					...(chosenModelId ? { efficiency: chosenModelId } : {}),
					...(state.currentEffortId ? { effort: state.currentEffortId } : {}),
				};

				try {
					const probeCursor = ctx.bridge.mark();
					ctx.logger.info('Step 6', `Probing harness '${harnessId}' with lightweight prompt`, {
						modelId: chosenModelId ?? null,
						prompt: probePrompt,
					});

					ctx.bridge.sendToHost({
						type: 'sendMessage',
						text: probePrompt,
						selectedOptions,
					});

					const turnStartOrError = await ctx.bridge.waitForMessage(
						(
							msg
						): msg is Extract<
							AnyHostToWebviewMessage,
							{ type: 'turnStarted' } | { type: 'messageAdded' }
						> =>
							(msg.type === 'turnStarted' && msg.harnessId === harnessId) ||
							(msg.type === 'messageAdded' &&
								msg.message.role === 'assistant' &&
								msg.message.status === 'error'),
						CONNECT_TIMEOUT_MS,
						probeCursor,
						`probe turnStarted on ${harnessId}`
					);

					if (turnStartOrError.type !== 'turnStarted') {
						const reason =
							turnStartOrError.message.errorMessage ??
							turnStartOrError.message.text ??
							'assistant error';
						ctx.logger.warn('Step 6', `Probe failed on '${harnessId}'; trying next harness`, {
							reason,
						});
						failures.push({ harnessId, reason });
						continue;
					}

					const turnCompleted = await ctx.bridge.waitForMessage(
						(msg): msg is Extract<AnyHostToWebviewMessage, { type: 'turnCompleted' }> =>
							msg.type === 'turnCompleted' && msg.turnId === turnStartOrError.turnId,
						PROBE_TURN_TIMEOUT_MS,
						probeCursor,
						`probe turnCompleted on ${harnessId}`
					);

					if (turnCompleted.status !== 'completed') {
						const reason =
							turnCompleted.errorMessage ?? `turn status=${turnCompleted.status}`;
						ctx.logger.warn('Step 6', `Probe turn did not complete on '${harnessId}'; trying next`, {
							status: turnCompleted.status,
							reason,
						});
						failures.push({ harnessId, reason });
						continue;
					}

					const responseText = (turnCompleted.finalMessage?.text ?? '').trim();
					if (!responseText) {
						ctx.logger.warn('Step 6', `Probe returned empty text on '${harnessId}'; trying next`);
						failures.push({ harnessId, reason: 'Empty probe response' });
						continue;
					}

					probePreview = responseText.replace(/\s+/g, ' ').slice(0, 120);
					ctx.logger.info('Step 6', `Harness '${harnessId}' passed working probe`, {
						modelId: chosenModelId ?? null,
						probePreview,
					});
				} catch (error) {
					const reason = error instanceof Error ? error.message : String(error);
					ctx.logger.warn('Step 6', `Probe threw on '${harnessId}'; trying next harness`, {
						reason,
					});
					failures.push({ harnessId, reason });
					continue;
				}
			}

			const selection: WorkingHarnessSelection = {
				harnessId,
				modeId: state.currentModeId,
				modelId: chosenModelId,
				effortId: state.currentEffortId,
				probeResponsePreview: probePreview,
			};
			ctx.state.workingHarness = selection;

			ctx.logger.stepDone(6, 'Choose harness, select model, and verify harness is working', startedAt, {
				workingHarness: selection,
				failedCandidates: failures,
			});

			return selection;
		}
	} finally {
		// Restore Step 4 chat selections into LineStore and ContextStore.
		if (savedChatChunks.length > 0) {
			ctx.sidePanelProvider.getChatSelectionStore().addChunks(savedChatChunks);
			ctx.sidePanelProvider.addLineChunksToContext(savedChatChunks, false);
		}
	}

	assert.fail(
		`No working agent harness found. Tried ${orderedCandidates.length} candidate(s): ${JSON.stringify(failures)}`
	);
}
