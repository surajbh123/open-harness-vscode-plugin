import {
	ContextReference,
	formatLineRange,
} from '../../../../../../stateStore/context/contextTypes';
import type { UserMessage } from '../../../../../../stateStore/messageTypes';
import type { VsCodeWebviewApi } from '../state/composerState';

/** Formats the display text inside an inline clickable mention pill. */
function formatInlinePillLabel(ref: ContextReference): string {
	if (ref.kind === 'folder') {
		return ref.relativePath || ref.displayName;
	}
	if (ref.kind === 'lines') {
		return `${ref.displayName} • ${formatLineRange(ref.startLine, ref.endLine)}`;
	}
	return ref.displayName;
}

/** Builds a clickable inline reference pill button for a resolved context item. */
function buildInlineRefPill(
	ref: ContextReference,
	icons: Readonly<Record<string, string>>,
	vscode: VsCodeWebviewApi
): HTMLButtonElement {
	const pill = document.createElement('button');
	pill.type = 'button';
	pill.className = `hk-inline-ref hk-inline-ref--${ref.kind}`;
	pill.title =
		ref.kind === 'lines'
			? `${ref.path} (${formatLineRange(ref.startLine, ref.endLine)})`
			: ref.path;

	const iconSpan = document.createElement('span');
	iconSpan.className = 'hk-inline-ref-icon';
	iconSpan.innerHTML = icons[ref.kind] ?? '';
	pill.appendChild(iconSpan);

	const labelSpan = document.createElement('span');
	labelSpan.className = 'hk-inline-ref-label';
	labelSpan.textContent = formatInlinePillLabel(ref);
	pill.appendChild(labelSpan);

	const arrowSpan = document.createElement('span');
	arrowSpan.className = 'hk-inline-ref-arrow';
	arrowSpan.innerHTML = icons['arrow-up-right'] ?? '↗';
	pill.appendChild(arrowSpan);

	pill.addEventListener('click', () => {
		vscode.postMessage({
			type: 'openContextItem',
			kind: ref.kind,
			path: ref.path,
			...(ref.kind === 'lines'
				? { startLine: ref.startLine, endLine: ref.endLine }
				: {}),
		});
	});

	return pill;
}

/**
 * Renders message text using XSS-safe DOM text nodes interleaved with clickable
 * inline reference pills wherever `message.inlineMentions` spans match attached context.
 */
export function renderMessageTextWithInlineRefs(
	container: HTMLElement,
	message: UserMessage,
	icons: Readonly<Record<string, string>>,
	vscode: VsCodeWebviewApi
): void {
	const spans = message.inlineMentions;
	if (!spans || spans.length === 0) {
		container.textContent = message.text;
		return;
	}

	const refMap = new Map<string, ContextReference>();
	for (const ref of message.attachedContext ?? []) {
		refMap.set(ref.id, ref);
	}
	for (const ref of message.references ?? []) {
		if (!refMap.has(ref.id)) {
			refMap.set(ref.id, ref);
		}
	}

	const sortedSpans = [...spans].sort((a, b) => a.start - b.start);
	let cursor = 0;

	for (const span of sortedSpans) {
		if (span.start < cursor || span.end > message.text.length || span.end <= span.start) {
			continue;
		}
		if (span.start > cursor) {
			container.appendChild(
				document.createTextNode(message.text.slice(cursor, span.start))
			);
		}

		const resolved = refMap.get(span.contextId);
		if (resolved) {
			container.appendChild(buildInlineRefPill(resolved, icons, vscode));
		} else {
			container.appendChild(
				document.createTextNode(message.text.slice(span.start, span.end))
			);
		}
		cursor = span.end;
	}

	if (cursor < message.text.length) {
		container.appendChild(document.createTextNode(message.text.slice(cursor)));
	}
}
