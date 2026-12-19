import {
	createStreamingMarkdownController,
	type MarkdownRenderContext,
	type StreamingMarkdownController,
} from './markdownRenderer';

/** Controller for a collapsible assistant Reasoning / Thinking accordion with live Markdown rendering. */
export interface ReasoningBlockController {
	readonly element: HTMLDetailsElement;
	appendDelta(delta: string): void;
	setComplete(isLiveTurn?: boolean): void;
	setHydratedText(text: string, thinkingDurationMs?: number): void;
}

/** Formats an elapsed thinking duration in whole seconds (e.g., `Thought for 7s` or `Thought for 1m 12s`). */
function formatThinkingDuration(elapsedMs: number): string {
	const totalSeconds = Math.max(1, Math.round(elapsedMs / 1000));
	if (totalSeconds < 60) {
		return `Thought for ${totalSeconds}s`;
	}
	const mins = Math.floor(totalSeconds / 60);
	const secs = totalSeconds % 60;
	return secs > 0 ? `Thought for ${mins}m ${secs}s` : `Thought for ${mins}m`;
}

/** Extracts a concise single-line preview snippet from raw reasoning text for the collapsed header. */
function extractThoughtPreview(rawText: string): string {
	const normalized = rawText
		.replace(/[`*_#>\[\]()]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	if (!normalized) {
		return '';
	}
	return normalized.length > 72 ? `${normalized.slice(0, 72)}…` : normalized;
}

/**
 * Creates a collapsible Reasoning/Thinking component inside an assistant turn bubble.
 * Renders reasoning prose with the shared Markdown engine, displays live thinking state
 * and elapsed duration, and respects manual user open/close toggles.
 */
export function createReasoningBlock(
	context: MarkdownRenderContext
): ReasoningBlockController {
	const details = document.createElement('details');
	details.className = 'hk-reasoning';

	const summary = document.createElement('summary');
	summary.className = 'hk-reasoning-summary';

	const indicator = document.createElement('span');
	indicator.className = 'hk-reasoning-indicator';
	if (context.icons.chevron) {
		indicator.insertAdjacentHTML('beforeend', context.icons.chevron);
	}
	summary.appendChild(indicator);

	const pulse = document.createElement('span');
	pulse.className = 'hk-reasoning-pulse is-hidden';
	summary.appendChild(pulse);

	const labelEl = document.createElement('span');
	labelEl.className = 'hk-reasoning-label';
	labelEl.textContent = 'Reasoning';
	summary.appendChild(labelEl);

	const previewEl = document.createElement('span');
	previewEl.className = 'hk-reasoning-preview';
	summary.appendChild(previewEl);

	details.appendChild(summary);

	const bodyEl = document.createElement('div');
	bodyEl.className = 'hk-reasoning-body hk-md-root';
	details.appendChild(bodyEl);

	const markdown: StreamingMarkdownController = createStreamingMarkdownController(bodyEl, context);

	let startedAtMs: number | undefined;
	let finished = false;
	let userInteracted = false;

	summary.addEventListener('click', () => {
		userInteracted = true;
	});

	/** Refreshes the collapsed single-line preview snippet from the latest reasoning text. */
	function updatePreview(): void {
		const snippet = extractThoughtPreview(markdown.getText());
		previewEl.textContent = snippet;
	}

	return {
		element: details,

		appendDelta(delta: string): void {
			if (!delta) {
				return;
			}
			if (startedAtMs === undefined) {
				startedAtMs = Date.now();
			}
			finished = false;
			details.classList.add('is-thinking');
			pulse.classList.remove('is-hidden');
			labelEl.textContent = 'Thinking…';
			markdown.appendDelta(delta);
			updatePreview();
		},

		setComplete(isLiveTurn = true): void {
			if (finished) {
				return;
			}
			finished = true;
			details.classList.remove('is-thinking');
			pulse.classList.add('is-hidden');
			markdown.finalize();
			updatePreview();

			if (isLiveTurn && startedAtMs !== undefined) {
				labelEl.textContent = formatThinkingDuration(Date.now() - startedAtMs);
			} else {
				labelEl.textContent = 'Reasoning';
			}

			if (!userInteracted) {
				details.open = false;
			}
		},

		setHydratedText(text: string, thinkingDurationMs?: number): void {
			finished = true;
			details.classList.remove('is-thinking');
			pulse.classList.add('is-hidden');
			labelEl.textContent =
				thinkingDurationMs !== undefined && thinkingDurationMs > 0
					? formatThinkingDuration(thinkingDurationMs)
					: 'Reasoning';
			markdown.setText(text);
			updatePreview();
		},
	};
}
