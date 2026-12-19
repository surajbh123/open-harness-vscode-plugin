import { renderMermaidDiagramCard } from '../../mermaid/client';
import type { VsCodeWebviewApi } from '../../promptInput/client/state/composerState';
import { renderCodeBlockComponent } from './codeBlockComponent';
import type {
	MarkdownBlock,
	MarkdownCalloutKind,
	MarkdownInlineNode,
} from './markdownParser';

/** Rendering helpers supplied to registered block renderers inside {@link BlockRendererRegistry}. */
export interface BlockRendererHelpers {
	icons: Readonly<Record<string, string>>;
	vscode: VsCodeWebviewApi;
	renderInlines: (nodes: readonly MarkdownInlineNode[]) => DocumentFragment;
	renderBlock: (block: MarkdownBlock) => HTMLElement;
}

/** Function rendering a specific {@link MarkdownBlock} variant into a DOM element. */
export type BlockRendererFn<TBlock extends MarkdownBlock = MarkdownBlock> = (
	block: TBlock,
	helpers: BlockRendererHelpers
) => HTMLElement;

/** Pluggable block-type renderer registry enabling new harness block formats without editing core streaming logic. */
export interface BlockRendererRegistry {
	register<TType extends MarkdownBlock['type']>(
		type: TType,
		renderer: BlockRendererFn<Extract<MarkdownBlock, { type: TType }>>
	): void;
	render(block: MarkdownBlock, helpers: BlockRendererHelpers): HTMLElement;
}

const CALLOUT_LABELS: Readonly<Record<MarkdownCalloutKind, string>> = {
	note: 'Note',
	tip: 'Tip',
	important: 'Important',
	warning: 'Warning',
	caution: 'Caution',
};

/** Safe fallback renderer displaying unrecognized block sources as plain text. */
function renderFallbackBlock(block: MarkdownBlock): HTMLElement {
	const pre = document.createElement('pre');
	pre.className = 'hk-md-fallback';
	pre.textContent = block.source;
	return pre;
}

/**
 * Creates a default {@link BlockRendererRegistry} pre-populated with renderers for
 * headings, paragraphs, code blocks, horizontal rules, blockquotes/callouts, safe
 * `<details>` accordions, nested/task lists, and scrollable aligned GFM tables.
 */
export function createDefaultBlockRendererRegistry(): BlockRendererRegistry {
	const handlers = new Map<string, BlockRendererFn<MarkdownBlock>>();

	const registry: BlockRendererRegistry = {
		register<TType extends MarkdownBlock['type']>(
			type: TType,
			renderer: BlockRendererFn<Extract<MarkdownBlock, { type: TType }>>
		): void {
			handlers.set(type, renderer as BlockRendererFn<MarkdownBlock>);
		},

		render(block: MarkdownBlock, helpers: BlockRendererHelpers): HTMLElement {
			const handler = handlers.get(block.type);
			if (!handler) {
				return renderFallbackBlock(block);
			}
			return handler(block, helpers);
		},
	};

	registry.register('heading', (block, helpers) => {
		const heading = document.createElement(`h${block.level}`);
		heading.className = `hk-md-heading hk-md-h${block.level}`;
		heading.appendChild(helpers.renderInlines(block.inlines));
		return heading;
	});

	registry.register('paragraph', (block, helpers) => {
		const p = document.createElement('p');
		p.className = 'hk-md-p';
		p.appendChild(helpers.renderInlines(block.inlines));
		return p;
	});

	registry.register('code', (block, helpers) => {
		if (block.language === 'mermaid') {
			return renderMermaidDiagramCard({
				code: block.code,
				closed: block.closed,
				icons: helpers.icons,
			});
		}
		return renderCodeBlockComponent(block, helpers.icons);
	});

	registry.register('hr', () => {
		const hr = document.createElement('hr');
		hr.className = 'hk-md-hr';
		return hr;
	});

	registry.register('blockquote', (block, helpers) => {
		const bq = document.createElement('blockquote');
		bq.className = block.callout
			? `hk-md-blockquote hk-md-callout hk-md-callout--${block.callout}`
			: 'hk-md-blockquote';

		if (block.callout) {
			const title = document.createElement('div');
			title.className = 'hk-md-callout-title';
			title.textContent = CALLOUT_LABELS[block.callout];
			bq.appendChild(title);
		}

		for (const child of block.blocks) {
			bq.appendChild(helpers.renderBlock(child));
		}
		return bq;
	});

	registry.register('details', (block, helpers) => {
		const details = document.createElement('details');
		details.className = 'hk-md-details';
		if (block.open) {
			details.open = true;
		}
		const summary = document.createElement('summary');
		summary.className = 'hk-md-details-summary';
		summary.textContent = block.summary;
		details.appendChild(summary);

		const content = document.createElement('div');
		content.className = 'hk-md-details-body';
		for (const child of block.blocks) {
			content.appendChild(helpers.renderBlock(child));
		}
		details.appendChild(content);
		return details;
	});

	registry.register('list', (block, helpers) => {
		let listEl: HTMLOListElement | HTMLUListElement;
		if (block.ordered) {
			const ol = document.createElement('ol');
			ol.className = 'hk-md-list hk-md-ol';
			if (block.start !== 1) {
				ol.start = block.start;
			}
			listEl = ol;
		} else {
			const ul = document.createElement('ul');
			ul.className = 'hk-md-list hk-md-ul';
			listEl = ul;
		}

		for (const item of block.items) {
			const li = document.createElement('li');
			li.className = 'hk-md-li';
			if (item.checked !== undefined) {
				li.classList.add('hk-md-li--task');
				const box = document.createElement('span');
				box.className = item.checked ? 'hk-md-task-box is-checked' : 'hk-md-task-box';
				box.setAttribute('aria-hidden', 'true');
				box.textContent = item.checked ? '✓' : '';
				li.appendChild(box);
			}

			const contentWrap = item.checked !== undefined ? document.createElement('div') : li;
			if (item.checked !== undefined) {
				contentWrap.className = 'hk-md-task-content';
				li.appendChild(contentWrap);
			}

			for (let bIdx = 0; bIdx < item.blocks.length; bIdx += 1) {
				const childBlock = item.blocks[bIdx];
				if (bIdx === 0 && childBlock.type === 'paragraph') {
					const span = document.createElement('span');
					span.className = 'hk-md-li-text';
					span.appendChild(helpers.renderInlines(childBlock.inlines));
					contentWrap.appendChild(span);
				} else {
					contentWrap.appendChild(helpers.renderBlock(childBlock));
				}
			}

			listEl.appendChild(li);
		}
		return listEl;
	});

	registry.register('table', (block, helpers) => {
		const scrollWrap = document.createElement('div');
		scrollWrap.className = 'hk-md-table-wrap';

		const table = document.createElement('table');
		table.className = 'hk-md-table';

		const thead = document.createElement('thead');
		const headerRow = document.createElement('tr');
		for (let c = 0; c < block.headers.length; c += 1) {
			const th = document.createElement('th');
			const align = block.alignments[c];
			if (align) {
				th.style.textAlign = align;
			}
			th.appendChild(helpers.renderInlines(block.headers[c]));
			headerRow.appendChild(th);
		}
		thead.appendChild(headerRow);
		table.appendChild(thead);

		if (block.rows.length > 0) {
			const tbody = document.createElement('tbody');
			for (const row of block.rows) {
				const tr = document.createElement('tr');
				for (let c = 0; c < row.length; c += 1) {
					const td = document.createElement('td');
					const align = block.alignments[c];
					if (align) {
						td.style.textAlign = align;
					}
					td.appendChild(helpers.renderInlines(row[c]));
					tr.appendChild(td);
				}
				tbody.appendChild(tr);
			}
			table.appendChild(tbody);
		}

		scrollWrap.appendChild(table);
		return scrollWrap;
	});

	return registry;
}
