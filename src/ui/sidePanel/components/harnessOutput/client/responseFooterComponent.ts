import type { ChatMessageStatus, MessageUsageRecord } from '../../../../../stateStore/messageTypes';
import type { VsCodeWebviewApi } from '../../promptInput/client/state/composerState';
import { renderResponseExportActions } from './responseExportComponent';
import { renderResponseMetrics } from './responseMetricsComponent';

/** Input options for building a completed assistant response footer bar. */
export interface ResponseFooterOptions {
	messageId: string;
	harnessId?: string;
	harnessName?: string;
	modelId?: string;
	status?: ChatMessageStatus;
	getRawText: () => string;
	hasExportableContent?: boolean;
	usage?: MessageUsageRecord;
	timestamp?: number;
	completedAt?: number;
	durationMs?: number;
	firstTokenMs?: number;
	toolCallCount?: number;
	icons: Readonly<Record<string, string>>;
	vscode: VsCodeWebviewApi;
}

/**
 * Renders the modular action and telemetry footer attached to every completed assistant
 * response, composing {@link renderResponseExportActions} (Copy, Download `.txt`, Open Raw)
 * and {@link renderResponseMetrics} (duration, tokens spent, cost, tools, timestamp, and
 * collapsible full-stats drawer).
 */
export function renderResponseFooter(options: ResponseFooterOptions): HTMLDivElement {
	const footer = document.createElement('div');
	footer.className = 'hk-response-footer';

	const bar = document.createElement('div');
	bar.className = 'hk-response-footer-bar';

	const actionsEl = renderResponseExportActions({
		messageId: options.messageId,
		harnessId: options.harnessId,
		getRawText: options.getRawText,
		hasExportableContent: options.hasExportableContent,
		icons: options.icons,
		vscode: options.vscode,
	});
	bar.appendChild(actionsEl);

	const metrics = renderResponseMetrics({
		harnessId: options.harnessId,
		harnessName: options.harnessName,
		modelId: options.modelId,
		status: options.status,
		usage: options.usage,
		timestamp: options.timestamp,
		completedAt: options.completedAt,
		durationMs: options.durationMs,
		firstTokenMs: options.firstTokenMs,
		toolCallCount: options.toolCallCount,
		getRawText: options.getRawText,
		icons: options.icons,
	});
	bar.appendChild(metrics.summaryButton);

	footer.appendChild(bar);
	footer.appendChild(metrics.detailsPanel);

	return footer;
}
