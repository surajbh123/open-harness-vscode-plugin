import type { ChatMessageStatus, MessageUsageRecord } from '../../../../../stateStore/messageTypes';
import { copyTextToClipboard } from './codeBlockComponent';

/** Telemetry and turn-metadata payload consumed by {@link renderResponseMetrics}. */
export interface ResponseMetricsData {
	harnessId?: string;
	harnessName?: string;
	modelId?: string;
	status?: ChatMessageStatus;
	usage?: MessageUsageRecord;
	timestamp?: number;
	completedAt?: number;
	durationMs?: number;
	firstTokenMs?: number;
	toolCallCount?: number;
	getRawText: () => string;
	icons: Readonly<Record<string, string>>;
}

/** DOM elements produced by {@link renderResponseMetrics}: compact trigger + expandable drawer. */
export interface ResponseMetricsElements {
	summaryButton: HTMLButtonElement;
	detailsPanel: HTMLDivElement;
}

/** Formats token counts compactly (e.g., `1250` -> `1.3k`, `1500000` -> `1.5M`). */
export function formatCompactTokens(count: number): string {
	if (count >= 1_000_000) {
		return `${(count / 1_000_000).toFixed(1)}M`;
	}
	if (count >= 1_000) {
		return `${(count / 1_000).toFixed(1)}k`;
	}
	return String(Math.round(count));
}

/** Formats an elapsed duration in milliseconds into a concise human-readable string. */
export function formatDurationMs(durationMs: number): string {
	if (!Number.isFinite(durationMs) || durationMs < 0) {
		return '0ms';
	}
	if (durationMs < 1000) {
		return `${Math.round(durationMs)}ms`;
	}
	const totalSeconds = durationMs / 1000;
	if (totalSeconds < 60) {
		return `${totalSeconds.toFixed(totalSeconds < 10 ? 1 : 0)}s`;
	}
	const minutes = Math.floor(totalSeconds / 60);
	const remSeconds = Math.round(totalSeconds % 60);
	return remSeconds > 0 ? `${minutes}m ${remSeconds}s` : `${minutes}m`;
}

/** Formats an epoch timestamp into a short local clock string (`HH:MM` or `HH:MM:SS`). */
export function formatShortTime(epochMs: number, includeSeconds = false): string {
	const d = new Date(epochMs);
	const pad = (n: number): string => String(n).padStart(2, '0');
	const hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
	return includeSeconds ? `${hhmm}:${pad(d.getSeconds())}` : hhmm;
}

/** Formats a USD cost figure with adaptive precision for small per-turn charges. */
function formatUsd(costUsd: number): string {
	return `$${costUsd.toFixed(costUsd < 0.01 ? 4 : 3)}`;
}

/** Counts whitespace-delimited words in a response string. */
function countWords(text: string): number {
	const trimmed = text.trim();
	if (!trimmed) {
		return 0;
	}
	return trimmed.split(/\s+/).length;
}

/** Appends a single label/value telemetry cell into the expandable details grid. */
function appendMetricRow(grid: HTMLElement, label: string, value: string): void {
	const cell = document.createElement('div');
	cell.className = 'hk-response-detail-item';

	const keyEl = document.createElement('span');
	keyEl.className = 'hk-response-detail-label';
	keyEl.textContent = label;

	const valEl = document.createElement('span');
	valEl.className = 'hk-response-detail-value';
	valEl.textContent = value;

	cell.appendChild(keyEl);
	cell.appendChild(valEl);
	grid.appendChild(cell);
}

/** Appends a subtle compact telemetry pill inside the summary trigger button. */
function appendSummaryPill(
	container: HTMLElement,
	text: string,
	iconSvg?: string,
	extraClass?: string
): void {
	const pill = document.createElement('span');
	pill.className = extraClass ? `hk-response-metric-pill ${extraClass}` : 'hk-response-metric-pill';
	if (iconSvg) {
		pill.insertAdjacentHTML('beforeend', iconSvg);
	}
	const label = document.createElement('span');
	label.textContent = text;
	pill.appendChild(label);
	container.appendChild(pill);
}

/**
 * Normalizes a usage record's input token total for display.
 * Guards against legacy persisted records where `cachedInputTokens` was stored
 * disjointly from `inputTokens` (`cachedInputTokens > inputTokens`).
 */
function resolveEffectiveInputTokens(usage: MessageUsageRecord): number {
	return usage.cachedInputTokens > usage.inputTokens
		? usage.inputTokens + usage.cachedInputTokens
		: usage.inputTokens;
}

/** Builds a concise plain-text summary of turn telemetry for 1-click Copy Stats. */
function buildPlainTextStats(data: ResponseMetricsData, rawText: string): string {
	const lines: string[] = [];
	if (data.harnessName || data.harnessId) {
		lines.push(`Harness: ${data.harnessName ?? data.harnessId}`);
	}
	if (data.modelId) {
		lines.push(`Model: ${data.modelId}`);
	}
	if (data.status) {
		lines.push(`Status: ${data.status}`);
	}
	if (typeof data.durationMs === 'number') {
		lines.push(`Duration: ${formatDurationMs(data.durationMs)} (${data.durationMs}ms)`);
	}
	if (typeof data.firstTokenMs === 'number') {
		lines.push(`First token: ${formatDurationMs(data.firstTokenMs)}`);
	}
	if (data.usage) {
		const effectiveInput = resolveEffectiveInputTokens(data.usage);
		const total = effectiveInput + data.usage.outputTokens;
		lines.push(
			`Tokens: ${total.toLocaleString()} total (${effectiveInput.toLocaleString()} in, ${data.usage.outputTokens.toLocaleString()} out${
				data.usage.cachedInputTokens > 0
					? `, ${data.usage.cachedInputTokens.toLocaleString()} cached`
					: ''
			}${
				data.usage.reasoningTokens && data.usage.reasoningTokens > 0
					? `, ${data.usage.reasoningTokens.toLocaleString()} reasoning`
					: ''
			})`
		);
		if (
			typeof data.durationMs === 'number' &&
			data.durationMs > 0 &&
			data.usage.outputTokens > 0
		) {
			const tps = data.usage.outputTokens / (data.durationMs / 1000);
			lines.push(`Speed: ${tps.toFixed(1)} tok/s`);
		}
		if (typeof data.usage.costUsd === 'number' && data.usage.costUsd > 0) {
			lines.push(`Cost: ${formatUsd(data.usage.costUsd)}`);
		}
	}
	if (data.toolCallCount && data.toolCallCount > 0) {
		lines.push(`Tool calls: ${data.toolCallCount}`);
	}
	lines.push(`Output size: ${countWords(rawText).toLocaleString()} words, ${rawText.length.toLocaleString()} chars`);
	const doneEpoch = data.completedAt ?? data.timestamp;
	if (doneEpoch) {
		lines.push(`Time: ${formatShortTime(doneEpoch, true)}`);
	}
	return lines.join('\n');
}

/**
 * Renders the per-message telemetry summary trigger (time taken, tokens spent, cost,
 * tool count, and timestamp) paired with a collapsible Response Details breakdown panel
 * offering full token/latency stats and 1-click Copy Stats.
 */
export function renderResponseMetrics(data: ResponseMetricsData): ResponseMetricsElements {
	const usage = data.usage;
	const effectiveInputTokens = usage ? resolveEffectiveInputTokens(usage) : 0;
	const totalTokens = usage ? effectiveInputTokens + usage.outputTokens : 0;
	const hasTokens = totalTokens > 0;
	const hasCost = typeof usage?.costUsd === 'number' && usage.costUsd > 0;
	const hasDuration = typeof data.durationMs === 'number' && data.durationMs >= 0;
	const hasTools = typeof data.toolCallCount === 'number' && data.toolCallCount > 0;
	const doneEpoch = data.completedAt ?? data.timestamp;

	const summaryBtn = document.createElement('button');
	summaryBtn.type = 'button';
	summaryBtn.className = 'hk-response-metrics-toggle';
	summaryBtn.setAttribute('aria-expanded', 'false');

	const tooltipParts: string[] = [];
	if (hasDuration && data.durationMs !== undefined) {
		appendSummaryPill(summaryBtn, formatDurationMs(data.durationMs), data.icons.clock);
		tooltipParts.push(`Time: ${formatDurationMs(data.durationMs)}`);
	}
	if (hasTokens && usage) {
		appendSummaryPill(
			summaryBtn,
			`${formatCompactTokens(totalTokens)} tok`,
			data.icons.chart,
			'hk-response-metric-pill--tokens'
		);
		tooltipParts.push(
			`Tokens: ${effectiveInputTokens.toLocaleString()} in / ${usage.outputTokens.toLocaleString()} out`
		);
	}
	if (hasCost && usage?.costUsd !== undefined) {
		appendSummaryPill(summaryBtn, formatUsd(usage.costUsd));
		tooltipParts.push(`Cost: ${formatUsd(usage.costUsd)}`);
	}
	if (hasTools && data.toolCallCount !== undefined) {
		const label = data.toolCallCount === 1 ? '1 tool' : `${data.toolCallCount} tools`;
		appendSummaryPill(summaryBtn, label);
		tooltipParts.push(`Tools: ${data.toolCallCount}`);
	}
	if (doneEpoch) {
		appendSummaryPill(
			summaryBtn,
			formatShortTime(doneEpoch),
			undefined,
			'hk-response-metric-pill--time'
		);
		tooltipParts.push(`Finished at ${formatShortTime(doneEpoch, true)}`);
	}
	if (summaryBtn.childElementCount === 0) {
		appendSummaryPill(summaryBtn, 'Stats', data.icons.chart);
	}

	const chevron = document.createElement('span');
	chevron.className = 'hk-response-metrics-chevron';
	if (data.icons.chevron) {
		chevron.insertAdjacentHTML('beforeend', data.icons.chevron);
	}
	summaryBtn.appendChild(chevron);
	summaryBtn.title =
		tooltipParts.length > 0
			? `${tooltipParts.join(' · ')} — Click for full stats`
			: 'Click to view response details';

	// Collapsible details panel (populated lazily on first expand so initial render stays light)
	const detailsPanel = document.createElement('div');
	detailsPanel.className = 'hk-response-details is-hidden';
	let populated = false;

	/** Lazily builds the full telemetry breakdown grid and report export controls. */
	function populateDetails(): void {
		if (populated) {
			return;
		}
		populated = true;
		const rawText = data.getRawText();
		const grid = document.createElement('div');
		grid.className = 'hk-response-details-grid';

		if (data.harnessName || data.harnessId) {
			appendMetricRow(grid, 'Harness', data.harnessName ?? data.harnessId ?? 'Assistant');
		}
		if (data.modelId) {
			appendMetricRow(grid, 'Model', data.modelId);
		}
		if (hasDuration && data.durationMs !== undefined) {
			appendMetricRow(grid, 'Response Time', formatDurationMs(data.durationMs));
		}
		if (typeof data.firstTokenMs === 'number') {
			appendMetricRow(grid, 'First Token', formatDurationMs(data.firstTokenMs));
		}
		if (hasTokens && usage) {
			appendMetricRow(grid, 'Total Tokens', totalTokens.toLocaleString());
			appendMetricRow(grid, 'Input Tokens', effectiveInputTokens.toLocaleString());
			appendMetricRow(grid, 'Output Tokens', usage.outputTokens.toLocaleString());
			if (usage.cachedInputTokens > 0) {
				const cachePct =
					effectiveInputTokens > 0
						? ` (${Math.min(100, Math.round((usage.cachedInputTokens / effectiveInputTokens) * 100))}%)`
						: '';
				appendMetricRow(
					grid,
					'Cached Input',
					`${usage.cachedInputTokens.toLocaleString()}${cachePct}`
				);
			}
			if (usage.reasoningTokens !== undefined && usage.reasoningTokens > 0) {
				appendMetricRow(grid, 'Reasoning', usage.reasoningTokens.toLocaleString());
			}
			if (
				hasDuration &&
				data.durationMs !== undefined &&
				data.durationMs > 0 &&
				usage.outputTokens > 0
			) {
				const tps = usage.outputTokens / (data.durationMs / 1000);
				appendMetricRow(grid, 'Speed', `${tps.toFixed(1)} tok/s`);
			}
		}
		if (hasCost && usage?.costUsd !== undefined) {
			appendMetricRow(grid, 'Est. Cost', formatUsd(usage.costUsd));
		}
		if (hasTools && data.toolCallCount !== undefined) {
			appendMetricRow(grid, 'Tool Calls', String(data.toolCallCount));
		}
		const words = countWords(rawText);
		appendMetricRow(
			grid,
			'Output Size',
			`${words.toLocaleString()} words · ${rawText.length.toLocaleString()} chars`
		);
		if (doneEpoch) {
			appendMetricRow(grid, 'Completed At', formatShortTime(doneEpoch, true));
		}
		if (data.status && data.status !== 'completed') {
			appendMetricRow(
				grid,
				'Status',
				data.status === 'cancelled' ? 'Stopped' : 'Error'
			);
		}

		detailsPanel.appendChild(grid);

		// Secondary action strip inside details: Copy Stats
		const subActions = document.createElement('div');
		subActions.className = 'hk-response-details-actions';

		const copyStatsBtn = document.createElement('button');
		copyStatsBtn.type = 'button';
		copyStatsBtn.className = 'hk-response-action-btn';
		copyStatsBtn.title = 'Copy response metrics summary to clipboard';
		if (data.icons.copy) {
			copyStatsBtn.insertAdjacentHTML('beforeend', data.icons.copy);
		}
		const statsLabel = document.createElement('span');
		statsLabel.textContent = 'Copy Stats';
		copyStatsBtn.appendChild(statsLabel);
		let statsTimer: number | undefined;
		copyStatsBtn.addEventListener('click', () => {
			const statsText = buildPlainTextStats(data, data.getRawText());
			void copyTextToClipboard(statsText).then((ok) => {
				if (!ok) {
					return;
				}
				copyStatsBtn.classList.add('is-copied');
				statsLabel.textContent = 'Copied';
				if (statsTimer !== undefined) {
					window.clearTimeout(statsTimer);
				}
				statsTimer = window.setTimeout(() => {
					copyStatsBtn.classList.remove('is-copied');
					statsLabel.textContent = 'Copy Stats';
					statsTimer = undefined;
				}, 1500);
			});
		});
		subActions.appendChild(copyStatsBtn);

		detailsPanel.appendChild(subActions);
	}

	summaryBtn.addEventListener('click', () => {
		const willOpen = detailsPanel.classList.contains('is-hidden');
		if (willOpen) {
			populateDetails();
		}
		detailsPanel.classList.toggle('is-hidden', !willOpen);
		summaryBtn.classList.toggle('is-open', willOpen);
		summaryBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
	});

	return {
		summaryButton: summaryBtn,
		detailsPanel,
	};
}
