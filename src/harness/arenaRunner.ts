import * as crypto from 'crypto';
import * as vscode from 'vscode';
import type { MessageUsageRecord, ToolCallRecord } from '../stateStore/messageStore';
import type { HarnessDiagnosticsChannel } from './harnessDiagnosticsChannel';
import type { HarnessRegistry } from './harnessRegistry';
import type {
	HarnessId,
	IHarnessAdapter,
	NormalizedHarnessEvent,
	NormalizedTurnInput,
} from './harnessTypes';

/** Side identifier for a 2-harness Arena Mode comparison run. */
export type ArenaSide = 'left' | 'right';

/** Final comparison metrics and transcript produced by one side of an Arena run. */
export interface ArenaSideResult {
	side: ArenaSide;
	harnessId: HarnessId;
	displayName: string;
	status: 'completed' | 'cancelled' | 'error';
	text: string;
	thoughts: string;
	toolCalls: ToolCallRecord[];
	usage?: MessageUsageRecord;
	durationMs: number;
	errorMessage?: string;
}

/** Combined result of a parallel 2-harness Arena comparison run. */
export interface ArenaRunResult {
	arenaId: string;
	left: ArenaSideResult;
	right: ArenaSideResult;
}

/** Incremental progress events emitted while both Arena harnesses stream concurrently. */
export type ArenaProgressEvent =
	| {
			type: 'arena.started';
			arenaId: string;
			leftHarnessId: HarnessId;
			rightHarnessId: HarnessId;
	  }
	| {
			type: 'arena.delta';
			arenaId: string;
			side: ArenaSide;
			harnessId: HarnessId;
			kind: 'text' | 'thought';
			delta: string;
	  }
	| {
			type: 'arena.side_completed';
			arenaId: string;
			result: ArenaSideResult;
	  }
	| {
			type: 'arena.completed';
			arenaId: string;
			result: ArenaRunResult;
	  };

/** Options for launching a parallel 2-harness comparison via {@link ArenaRunner}. */
export interface ArenaRunOptions {
	leftHarnessId: HarnessId;
	rightHarnessId: HarnessId;
	input: NormalizedTurnInput;
	cwd?: string;
}

/**
 * Parallel 2-harness comparison runner ("Arena Mode").
 * Dispatches one prompt to two selected agent harnesses concurrently in read-only/plan
 * isolation (`modeId: 'plan'`) so both agents can be compared side-by-side on reasoning,
 * latency, token usage, and proposed edits without colliding on workspace files.
 */
export class ArenaRunner {
	private readonly registry: HarnessRegistry;
	private readonly diagnostics: HarnessDiagnosticsChannel;
	private readonly eventEmitter = new vscode.EventEmitter<ArenaProgressEvent>();
	private readonly activeAdapters = new Set<IHarnessAdapter>();

	/** Creates an Arena Mode runner backed by {@link HarnessRegistry}. */
	public constructor(registry: HarnessRegistry, diagnostics: HarnessDiagnosticsChannel) {
		this.registry = registry;
		this.diagnostics = diagnostics;
	}

	/** Subscribes to live streaming and completion events from active Arena runs. */
	public onEvent(listener: (event: ArenaProgressEvent) => void): vscode.Disposable {
		return this.eventEmitter.event(listener);
	}

	/**
	 * Executes a prompt against two harnesses concurrently in read-only/plan isolation
	 * and resolves once both sides have completed, cancelled, or errored.
	 */
	public async runComparison(options: ArenaRunOptions): Promise<ArenaRunResult> {
		const arenaId = `arena-${crypto.randomUUID()}`;
		const cwd =
			options.cwd ??
			vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ??
			process.cwd();

		this.diagnostics.info('arena', 'Starting parallel Arena comparison', {
			arenaId,
			left: options.leftHarnessId,
			right: options.rightHarnessId,
		});

		this.eventEmitter.fire({
			type: 'arena.started',
			arenaId,
			leftHarnessId: options.leftHarnessId,
			rightHarnessId: options.rightHarnessId,
		});

		const [left, right] = await Promise.all([
			this.runSingleSide(arenaId, 'left', options.leftHarnessId, options.input, cwd),
			this.runSingleSide(arenaId, 'right', options.rightHarnessId, options.input, cwd),
		]);

		const combined: ArenaRunResult = { arenaId, left, right };
		this.eventEmitter.fire({
			type: 'arena.completed',
			arenaId,
			result: combined,
		});
		return combined;
	}

	/** Cancels and disposes any currently running Arena harness adapters. */
	public async cancelAll(): Promise<void> {
		const adapters = [...this.activeAdapters];
		this.activeAdapters.clear();
		await Promise.all(
			adapters.map(async (adapter) => {
				try {
					await adapter.dispose();
				} catch {
					// Ignore teardown race errors.
				}
			})
		);
	}

	/** Disposes the runner and terminates any active Arena child processes. */
	public async dispose(): Promise<void> {
		await this.cancelAll();
		this.eventEmitter.dispose();
	}

	/** Runs one side of an Arena comparison in isolated read-only/plan mode. */
	private async runSingleSide(
		arenaId: string,
		side: ArenaSide,
		harnessId: HarnessId,
		input: NormalizedTurnInput,
		cwd: string
	): Promise<ArenaSideResult> {
		const startedAt = Date.now();
		const displayName = this.registry.getConfig(harnessId)?.displayName ?? harnessId;
		let adapter: IHarnessAdapter | undefined;
		let subscription: vscode.Disposable | undefined;

		let text = '';
		let thoughts = '';
		const toolCalls = new Map<string, ToolCallRecord>();
		let usage: MessageUsageRecord | undefined;

		try {
			adapter = await this.registry.createAdapter(harnessId);
			this.activeAdapters.add(adapter);

			const capabilities = await adapter.connect({ cwd });
			const sessionInfo = await adapter.startSession({
				cwd,
				// Prefer read-only/plan mode so parallel Arena runs never collide on disk writes.
				modeId: 'plan',
			});

			if (capabilities.dynamicModes) {
				const planMode = sessionInfo.modes?.find((m) =>
					m.id.toLowerCase().includes('plan')
				);
				if (planMode && sessionInfo.currentModeId !== planMode.id) {
					await adapter.setSessionOption(sessionInfo.sessionId, 'mode', planMode.id);
				}
			}

			const completion = await new Promise<{
				status: 'completed' | 'cancelled' | 'error';
				errorMessage?: string;
			}>((resolve, reject) => {
				if (!adapter) {
					reject(new Error('Adapter unexpectedly missing.'));
					return;
				}
				subscription = adapter.onEvent((event: NormalizedHarnessEvent) => {
					if (event.type === 'assistant.text.delta') {
						text += event.delta;
						this.eventEmitter.fire({
							type: 'arena.delta',
							arenaId,
							side,
							harnessId,
							kind: 'text',
							delta: event.delta,
						});
					} else if (event.type === 'assistant.thought.delta') {
						thoughts += event.delta;
						this.eventEmitter.fire({
							type: 'arena.delta',
							arenaId,
							side,
							harnessId,
							kind: 'thought',
							delta: event.delta,
						});
					} else if (event.type === 'tool.started') {
						toolCalls.set(event.toolCallId, {
							toolCallId: event.toolCallId,
							kind: event.kind,
							title: event.title,
							status: event.status,
							locations: event.locations,
						});
					} else if (event.type === 'tool.completed') {
						const existing = toolCalls.get(event.toolCallId);
						if (existing) {
							toolCalls.set(event.toolCallId, {
								...existing,
								status: event.status,
								output: event.output,
							});
						}
					} else if (event.type === 'diff.proposed' || event.type === 'diff.applied') {
						const existing = toolCalls.get(event.toolCallId);
						if (existing) {
							toolCalls.set(event.toolCallId, {
								...existing,
								diff: event.diff,
							});
						}
					} else if (event.type === 'usage.updated' && event.usage.turnUsage) {
						usage = event.usage.turnUsage;
					} else if (event.type === 'interaction.approval_requested') {
						// Automatically deny mutating approvals in read-only Arena Mode.
						void adapter?.resolveInteraction(event.requestId, {
							kind: 'approval',
							decision: 'deny',
							feedback: 'Arena Mode runs in read-only comparison isolation.',
						});
					} else if (event.type === 'turn.completed') {
						if (event.finalText && !text) {
							text = event.finalText;
						}
						resolve({
							status:
								event.status === 'success'
									? 'completed'
									: event.status === 'cancelled'
										? 'cancelled'
										: 'error',
							errorMessage: event.error,
						});
					}
				});

				void adapter.sendTurn(sessionInfo.sessionId, input).catch(reject);
			});

			const sideResult: ArenaSideResult = {
				side,
				harnessId,
				displayName,
				status: completion.status,
				text,
				thoughts,
				toolCalls: [...toolCalls.values()],
				usage,
				durationMs: Date.now() - startedAt,
				errorMessage: completion.errorMessage,
			};
			this.eventEmitter.fire({ type: 'arena.side_completed', arenaId, result: sideResult });
			return sideResult;
		} catch (error) {
			const sideResult: ArenaSideResult = {
				side,
				harnessId,
				displayName,
				status: 'error',
				text,
				thoughts,
				toolCalls: [...toolCalls.values()],
				usage,
				durationMs: Date.now() - startedAt,
				errorMessage: error instanceof Error ? error.message : String(error),
			};
			this.eventEmitter.fire({ type: 'arena.side_completed', arenaId, result: sideResult });
			return sideResult;
		} finally {
			subscription?.dispose();
			if (adapter) {
				this.activeAdapters.delete(adapter);
				await adapter.dispose();
			}
		}
	}
}
