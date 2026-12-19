import type { MessageUsageRecord } from '../../../../../stateStore/messageStore';
import { copyTextToClipboard } from './codeBlockComponent';

/** Input options for building a completed assistant response footer bar. */
export interface ResponseFooterOptions {
	getRawText: () => string;
	usage?: MessageUsageRecord;
	icons: Readonly<Record<string, string>>;
}

/** Formats token counts compactly (e.g., `1250` -> `1.3k`). */
function formatCompactTokens(count: number): string {
	if (count >= 1_000_000) {
		return `${(count / 1_000_000).toFixed(1)}M`;
	}
	if (count >= 1_000) {
		return `${(count / 1_000).toFixed(1)}k`;
	}
	return String(count);
}

/** Formats a compact token/cost summary string when turn usage metrics are present. */
function formatUsageSummary(usage?: MessageUsageRecord): string {
	if (!usage) {
		return '';
	}
	const parts: string[] = [];
	if (usage.inputTokens > 0) {
		parts.push(`${formatCompactTokens(usage.inputTokens)} in`);
	}
	if (usage.outputTokens > 0) {
		parts.push(`${formatCompactTokens(usage.outputTokens)} out`);
	}
	if (typeof usage.costUsd === 'number' && usage.costUsd > 0) {
		parts.push(`$${usage.costUsd.toFixed(usage.costUsd < 0.01 ? 4 : 3)}`);
	}
	return parts.join(' · ');
}

/**
 * Renders the subtle action and telemetry footer attached to completed assistant turns,
 * providing 1-click Copy Markdown with confirmation feedback and optional token/cost stats.
 */
export function renderResponseFooter(options: ResponseFooterOptions): HTMLDivElement {
	const footer = document.createElement('div');
	footer.className = 'hk-response-footer';

	const left = document.createElement('div');
	left.className = 'hk-response-footer-actions';

	const copyBtn = document.createElement('button');
	copyBtn.type = 'button';
	copyBtn.className = 'hk-response-action-btn';
	copyBtn.title = 'Copy response as Markdown';
	if (options.icons.copy) {
		copyBtn.insertAdjacentHTML('beforeend', options.icons.copy);
	}
	const copyText = document.createElement('span');
	copyText.textContent = 'Copy';
	copyBtn.appendChild(copyText);

	let resetTimer: number | undefined;
	copyBtn.addEventListener('click', () => {
		const raw = options.getRawText();
		if (!raw) {
			return;
		}
		void copyTextToClipboard(raw).then((ok) => {
			if (!ok) {
				return;
			}
			copyBtn.classList.add('is-copied');
			copyBtn.replaceChildren();
			if (options.icons.check) {
				copyBtn.insertAdjacentHTML('beforeend', options.icons.check);
			}
			const done = document.createElement('span');
			done.textContent = 'Copied';
			copyBtn.appendChild(done);

			if (resetTimer !== undefined) {
				window.clearTimeout(resetTimer);
			}
			resetTimer = window.setTimeout(() => {
				copyBtn.classList.remove('is-copied');
				copyBtn.replaceChildren();
				if (options.icons.copy) {
					copyBtn.insertAdjacentHTML('beforeend', options.icons.copy);
				}
				const again = document.createElement('span');
				again.textContent = 'Copy';
				copyBtn.appendChild(again);
				resetTimer = undefined;
			}, 1600);
		});
	});
	left.appendChild(copyBtn);
	footer.appendChild(left);

	const usageText = formatUsageSummary(options.usage);
	if (usageText) {
		const meta = document.createElement('span');
		meta.className = 'hk-response-footer-meta';
		meta.textContent = usageText;
		footer.appendChild(meta);
	}

	return footer;
}
