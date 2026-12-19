import type { VsCodeWebviewApi } from '../../promptInput/client/state/composerState';
import {
	type BlockRendererHelpers,
	type BlockRendererRegistry,
	createDefaultBlockRendererRegistry,
} from './blockRegistry';
import {
	isSafeExternalHref,
	parseFileLinkTarget,
	parseInlineCodeFileRef,
	renderExternalLinkAnchor,
	renderFileLinkPill,
} from './fileLinkComponent';
import {
	type MarkdownBlock,
	type MarkdownInlineNode,
	parseMarkdownBlocks,
} from './markdownParser';
import { normalizeRawJsonResponse, stripAnsiCodes } from './outputNormalizer';

/** Rendering dependencies passed into Markdown DOM renderers. */
export interface MarkdownRenderContext {
	icons: Readonly<Record<string, string>>;
	vscode: VsCodeWebviewApi;
	registry?: BlockRendererRegistry;
}

/** Stateful incremental Markdown renderer attached to a streaming assistant body element. */
export interface StreamingMarkdownController {
	setText(text: string): void;
	appendDelta(delta: string): void;
	finalize(finalText?: string): void;
	getText(): string;
}

interface RenderedBlockEntry {
	source: string;
	element: HTMLElement;
}

const defaultBlockRegistry = createDefaultBlockRendererRegistry();

/** Renders an array of parsed inline Markdown AST nodes into XSS-safe DOM nodes. */
export function renderInlineNodes(
	nodes: readonly MarkdownInlineNode[],
	context: MarkdownRenderContext
): DocumentFragment {
	const fragment = document.createDocumentFragment();

	for (const node of nodes) {
		switch (node.type) {
			case 'text': {
				fragment.appendChild(document.createTextNode(node.value));
				break;
			}
			case 'break': {
				fragment.appendChild(document.createElement('br'));
				break;
			}
			case 'code': {
				// Promote inline code citations like `src/app/Foo.ts:42-50` into clickable file pills.
				const inlineFileTarget = parseInlineCodeFileRef(node.value);
				if (inlineFileTarget) {
					fragment.appendChild(
						renderFileLinkPill(inlineFileTarget, node.value, context.icons, context.vscode)
					);
					break;
				}
				const code = document.createElement('code');
				code.className = 'hk-md-inline-code';
				code.textContent = node.value;
				fragment.appendChild(code);
				break;
			}
			case 'strong': {
				const strong = document.createElement('strong');
				strong.appendChild(renderInlineNodes(node.children, context));
				fragment.appendChild(strong);
				break;
			}
			case 'em': {
				const em = document.createElement('em');
				em.appendChild(renderInlineNodes(node.children, context));
				fragment.appendChild(em);
				break;
			}
			case 'del': {
				const del = document.createElement('del');
				del.appendChild(renderInlineNodes(node.children, context));
				fragment.appendChild(del);
				break;
			}
			case 'link': {
				const fileTarget = parseFileLinkTarget(node.href);
				if (fileTarget) {
					fragment.appendChild(
						renderFileLinkPill(fileTarget, node.labelText, context.icons, context.vscode)
					);
				} else if (isSafeExternalHref(node.href)) {
					fragment.appendChild(
						renderExternalLinkAnchor(
							node.href,
							node.children,
							(childNodes) => renderInlineNodes(childNodes, context),
							context.icons,
							context.vscode
						)
					);
				} else {
					// Render unsupported/unsafe link schemes safely as plain text.
					fragment.appendChild(renderInlineNodes(node.children, context));
				}
				break;
			}
		}
	}

	return fragment;
}

/** Renders a single top-level or nested {@link MarkdownBlock} through the pluggable {@link BlockRendererRegistry}. */
export function renderMarkdownBlock(
	block: MarkdownBlock,
	context: MarkdownRenderContext
): HTMLElement {
	const registry = context.registry ?? defaultBlockRegistry;
	const helpers: BlockRendererHelpers = {
		icons: context.icons,
		vscode: context.vscode,
		renderInlines: (nodes) => renderInlineNodes(nodes, context),
		renderBlock: (child) => renderMarkdownBlock(child, context),
	};
	return registry.render(block, helpers);
}

/**
 * Creates a streaming-safe incremental Markdown controller bound to `container`.
 * Preserves already-completed top-level block DOM nodes across streaming deltas (preventing
 * flicker and preserving user text selections or code-block scroll state), coalesces rapid
 * delta bursts onto `requestAnimationFrame`, and auto-wraps standalone JSON payloads on finalize.
 */
export function createStreamingMarkdownController(
	container: HTMLElement,
	context: MarkdownRenderContext
): StreamingMarkdownController {
	let rawText = '';
	let renderedBlocks: RenderedBlockEntry[] = [];
	let rafHandle: number | undefined;

	/** Diffs parsed top-level blocks against cached DOM elements, keeping unchanged prefix blocks intact. */
	function renderNow(markdownSource: string): void {
		const nextBlocks = parseMarkdownBlocks(markdownSource);

		let sharedPrefix = 0;
		const maxShared = Math.min(renderedBlocks.length, nextBlocks.length);
		while (
			sharedPrefix < maxShared &&
			renderedBlocks[sharedPrefix].source === nextBlocks[sharedPrefix].source
		) {
			sharedPrefix += 1;
		}

		while (renderedBlocks.length > sharedPrefix) {
			const removed = renderedBlocks.pop();
			removed?.element.remove();
		}

		const fragment = document.createDocumentFragment();
		for (let i = sharedPrefix; i < nextBlocks.length; i += 1) {
			const block = nextBlocks[i];
			const element = renderMarkdownBlock(block, context);
			renderedBlocks.push({ source: block.source, element });
			fragment.appendChild(element);
		}
		if (fragment.childNodes.length > 0) {
			container.appendChild(fragment);
		}
	}

	/** Schedules a single frame-coalesced render flush for streaming deltas. */
	function scheduleFlush(): void {
		if (rafHandle !== undefined) {
			return;
		}
		rafHandle = window.requestAnimationFrame(() => {
			rafHandle = undefined;
			renderNow(rawText);
		});
	}

	/** Cancels any pending animation frame callback before an immediate render. */
	function cancelScheduledFlush(): void {
		if (rafHandle !== undefined) {
			window.cancelAnimationFrame(rafHandle);
			rafHandle = undefined;
		}
	}

	return {
		setText(text: string): void {
			cancelScheduledFlush();
			rawText = stripAnsiCodes(text);
			container.replaceChildren();
			renderedBlocks = [];
			renderNow(normalizeRawJsonResponse(rawText));
		},

		appendDelta(delta: string): void {
			if (!delta) {
				return;
			}
			rawText += stripAnsiCodes(delta);
			scheduleFlush();
		},

		finalize(finalText?: string): void {
			cancelScheduledFlush();
			if (typeof finalText === 'string' && finalText.length > 0) {
				rawText = stripAnsiCodes(finalText);
			}
			renderNow(normalizeRawJsonResponse(rawText));
		},

		getText(): string {
			return rawText;
		},
	};
}
