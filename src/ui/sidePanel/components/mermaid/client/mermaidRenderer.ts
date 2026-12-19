/** Input specification for rendering an interactive Mermaid diagram card. */
export interface MermaidDiagramOptions {
	code: string;
	closed?: boolean;
	icons?: Readonly<Record<string, string>>;
}

interface MermaidBootstrapConfig {
	mermaidScriptUri?: string;
	nonce?: string;
}

interface MermaidRenderOutput {
	svg: string;
	bindFunctions?: (element: Element) => void;
}

interface MermaidGlobalApi {
	initialize(config: Record<string, unknown>): void;
	render(id: string, text: string): Promise<MermaidRenderOutput>;
}

declare global {
	interface Window {
		__hkMermaidBootstrap?: MermaidBootstrapConfig;
		mermaid?: MermaidGlobalApi;
	}
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.25;

let mermaidLoadPromise: Promise<MermaidGlobalApi> | undefined;
let lastInitializedTheme: string | undefined;
let renderIdCounter = 0;
let themeObserverStarted = false;
let renderQueue: Promise<void> = Promise.resolve();
const activeDiagramRefreshers = new Set<() => void>();

/** Serializes Mermaid `render()` calls to avoid internal shared-state races when multiple diagrams hydrate at once. */
function enqueueMermaidRender<T>(task: () => Promise<T>): Promise<T> {
	const result = renderQueue.then(task, task);
	renderQueue = result.then(
		() => undefined,
		() => undefined
	);
	return result;
}

/** Copies plain text to the clipboard with an offscreen textarea fallback for restricted webview focus. */
async function copyText(text: string): Promise<boolean> {
	try {
		if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch {
		// Fall through to execCommand fallback.
	}

	try {
		const textarea = document.createElement('textarea');
		textarea.value = text;
		textarea.setAttribute('readonly', 'true');
		textarea.style.position = 'fixed';
		textarea.style.opacity = '0';
		textarea.style.pointerEvents = 'none';
		document.body.appendChild(textarea);
		textarea.select();
		const ok = document.execCommand('copy');
		textarea.remove();
		return ok;
	} catch {
		return false;
	}
}

/** Resolves the matching Mermaid theme (`default` vs `dark`) from VS Code's webview body classes. */
function resolveMermaidTheme(): 'default' | 'dark' {
	const cls = document.body.classList;
	if (cls.contains('vscode-light') && !cls.contains('vscode-high-contrast')) {
		return 'default';
	}
	return 'dark';
}

/** Initializes Mermaid with strict security settings whenever the active VS Code color theme changes. */
function ensureMermaidThemeInitialized(api: MermaidGlobalApi): void {
	const theme = resolveMermaidTheme();
	if (lastInitializedTheme === theme) {
		return;
	}
	api.initialize({
		startOnLoad: false,
		securityLevel: 'strict',
		suppressErrorRendering: true,
		theme,
		fontFamily: 'var(--vscode-font-family, sans-serif)',
	});
	lastInitializedTheme = theme;
}

/** Observes VS Code body theme class mutations so mounted Mermaid diagrams re-theme live. */
function ensureThemeObserver(): void {
	if (themeObserverStarted || typeof MutationObserver === 'undefined') {
		return;
	}
	themeObserverStarted = true;
	const observer = new MutationObserver(() => {
		const nextTheme = resolveMermaidTheme();
		if (nextTheme === lastInitializedTheme) {
			return;
		}
		for (const refresh of activeDiagramRefreshers) {
			refresh();
		}
	});
	observer.observe(document.body, {
		attributes: true,
		attributeFilter: ['class'],
	});
}

/**
 * Lazily injects the bundled `mermaid.min.js` script on first diagram encounter using
 * the CSP nonce from `window.__hkMermaidBootstrap`, avoiding startup overhead when no
 * Mermaid diagrams are present in the side panel.
 */
function loadMermaidRuntime(): Promise<MermaidGlobalApi> {
	if (window.mermaid && typeof window.mermaid.render === 'function') {
		return Promise.resolve(window.mermaid);
	}
	if (mermaidLoadPromise) {
		return mermaidLoadPromise;
	}

	const bootstrap = window.__hkMermaidBootstrap;
	if (!bootstrap?.mermaidScriptUri) {
		return Promise.reject(new Error('Mermaid runtime script URI is not configured.'));
	}

	mermaidLoadPromise = new Promise<MermaidGlobalApi>((resolve, reject) => {
		const script = document.createElement('script');
		script.src = bootstrap.mermaidScriptUri as string;
		if (bootstrap.nonce) {
			script.nonce = bootstrap.nonce;
			script.setAttribute('nonce', bootstrap.nonce);
		}
		script.async = true;
		script.onload = () => {
			if (window.mermaid && typeof window.mermaid.render === 'function') {
				resolve(window.mermaid);
			} else {
				mermaidLoadPromise = undefined;
				reject(new Error('Mermaid script loaded without exposing window.mermaid.'));
			}
		};
		script.onerror = () => {
			mermaidLoadPromise = undefined;
			reject(new Error('Failed to load bundled Mermaid runtime script.'));
		};
		document.head.appendChild(script);
	});

	return mermaidLoadPromise;
}

/**
 * Parses Mermaid's SVG output through `DOMParser` (falling back to HTML5 parsing when
 * `<foreignObject>` contains HTML void tags such as `<br>`) and strips any `<script>`
 * nodes, `on*` event attributes, or `javascript:` links defensively before mounting.
 */
export function parseSafeSvgElement(svgMarkup: string): SVGSVGElement | null {
	const parser = new DOMParser();
	let root: Element | null = null;

	const xmlDoc = parser.parseFromString(svgMarkup, 'image/svg+xml');
	if (!xmlDoc.querySelector('parsererror') && xmlDoc.documentElement?.tagName.toLowerCase() === 'svg') {
		root = xmlDoc.documentElement;
	} else {
		const htmlDoc = parser.parseFromString(svgMarkup, 'text/html');
		root = htmlDoc.querySelector('svg');
	}

	if (!root) {
		return null;
	}

	root.querySelectorAll('script').forEach((node) => node.remove());
	const allElements = [root, ...Array.from(root.querySelectorAll('*'))];
	for (const el of allElements) {
		for (const attr of Array.from(el.attributes)) {
			const lowerName = attr.name.toLowerCase();
			if (lowerName.startsWith('on')) {
				el.removeAttribute(attr.name);
				continue;
			}
			if (
				(lowerName === 'href' || lowerName === 'xlink:href') &&
				/^\s*javascript:/i.test(attr.value)
			) {
				el.removeAttribute(attr.name);
			}
		}
	}

	return document.importNode(root, true) as unknown as SVGSVGElement;
}

/** Formats a concise single-line message from a Mermaid parse or render exception. */
function formatMermaidError(error: unknown): string {
	const raw = error instanceof Error ? error.message : String(error);
	const firstLine = raw.split(/\r?\n/).find((line) => line.trim().length > 0) ?? 'Syntax error';
	return firstLine.length > 160 ? `${firstLine.slice(0, 160)}…` : firstLine;
}

/**
 * Renders a self-contained Mermaid diagram card with streaming-safe code preview while open,
 * lazy-loaded interactive SVG rendering once closed, Diagram/Code toggle, zoom controls,
 * 1-click Copy Source / Copy SVG actions, live VS Code theme syncing, and clean error fallback.
 */
export function renderMermaidDiagramCard(options: MermaidDiagramOptions): HTMLDivElement {
	const isClosed = options.closed !== false;
	const icons = options.icons ?? {};

	const wrapper = document.createElement('div');
	wrapper.className = 'hk-mermaid-card';
	if (!isClosed) {
		wrapper.classList.add('is-streaming');
	}

	const header = document.createElement('div');
	header.className = 'hk-mermaid-header';

	const left = document.createElement('div');
	left.className = 'hk-mermaid-header-left';

	const badge = document.createElement('span');
	badge.className = 'hk-mermaid-badge';
	badge.textContent = 'Mermaid';
	left.appendChild(badge);

	const statusEl = document.createElement('span');
	statusEl.className = 'hk-mermaid-status';
	statusEl.textContent = isClosed ? 'Rendering…' : 'Streaming…';
	left.appendChild(statusEl);
	header.appendChild(left);

	const actions = document.createElement('div');
	actions.className = 'hk-mermaid-actions';

	const modeGroup = document.createElement('div');
	modeGroup.className = 'hk-mermaid-mode-group';

	const diagramTabBtn = document.createElement('button');
	diagramTabBtn.type = 'button';
	diagramTabBtn.className = 'hk-mermaid-btn is-active';
	diagramTabBtn.textContent = 'Diagram';
	diagramTabBtn.disabled = !isClosed;

	const codeTabBtn = document.createElement('button');
	codeTabBtn.type = 'button';
	codeTabBtn.className = 'hk-mermaid-btn';
	codeTabBtn.textContent = 'Code';
	if (!isClosed) {
		diagramTabBtn.classList.remove('is-active');
		codeTabBtn.classList.add('is-active');
	}
	modeGroup.appendChild(diagramTabBtn);
	modeGroup.appendChild(codeTabBtn);
	actions.appendChild(modeGroup);

	const zoomGroup = document.createElement('div');
	zoomGroup.className = 'hk-mermaid-zoom-group is-hidden';

	const zoomOutBtn = document.createElement('button');
	zoomOutBtn.type = 'button';
	zoomOutBtn.className = 'hk-mermaid-btn hk-mermaid-btn--compact';
	zoomOutBtn.title = 'Zoom out';
	zoomOutBtn.textContent = '−';

	const zoomResetBtn = document.createElement('button');
	zoomResetBtn.type = 'button';
	zoomResetBtn.className = 'hk-mermaid-btn hk-mermaid-btn--compact';
	zoomResetBtn.title = 'Reset zoom (100%)';
	zoomResetBtn.textContent = '100%';

	const zoomInBtn = document.createElement('button');
	zoomInBtn.type = 'button';
	zoomInBtn.className = 'hk-mermaid-btn hk-mermaid-btn--compact';
	zoomInBtn.title = 'Zoom in';
	zoomInBtn.textContent = '+';

	zoomGroup.appendChild(zoomOutBtn);
	zoomGroup.appendChild(zoomResetBtn);
	zoomGroup.appendChild(zoomInBtn);
	actions.appendChild(zoomGroup);

	const copySvgBtn = document.createElement('button');
	copySvgBtn.type = 'button';
	copySvgBtn.className = 'hk-mermaid-btn is-hidden';
	copySvgBtn.title = 'Copy rendered SVG markup';
	copySvgBtn.textContent = 'SVG';
	actions.appendChild(copySvgBtn);

	const copySourceBtn = document.createElement('button');
	copySourceBtn.type = 'button';
	copySourceBtn.className = 'hk-mermaid-btn';
	copySourceBtn.title = 'Copy Mermaid source';
	copySourceBtn.textContent = 'Copy';
	actions.appendChild(copySourceBtn);

	header.appendChild(actions);
	wrapper.appendChild(header);

	const errorBanner = document.createElement('div');
	errorBanner.className = 'hk-mermaid-error is-hidden';
	wrapper.appendChild(errorBanner);

	const diagramViewport = document.createElement('div');
	diagramViewport.className = 'hk-mermaid-viewport';
	if (!isClosed) {
		diagramViewport.classList.add('is-hidden');
	}

	const diagramCanvas = document.createElement('div');
	diagramCanvas.className = 'hk-mermaid-canvas';
	diagramViewport.appendChild(diagramCanvas);
	wrapper.appendChild(diagramViewport);

	const codePre = document.createElement('pre');
	codePre.className = 'hk-mermaid-source';
	if (isClosed) {
		codePre.classList.add('is-hidden');
	}
	const codeEl = document.createElement('code');
	codeEl.textContent = options.code;
	codePre.appendChild(codeEl);
	wrapper.appendChild(codePre);

	let currentZoom = 1;
	let renderedSvgMarkup = '';
	let baseSvgWidthPx: number | undefined;
	let activeMode: 'diagram' | 'code' = isClosed ? 'diagram' : 'code';

	/** Updates tab highlights and visibility when switching between Diagram and Code views. */
	function setViewMode(mode: 'diagram' | 'code'): void {
		activeMode = mode;
		const showDiagram = mode === 'diagram';
		diagramTabBtn.classList.toggle('is-active', showDiagram);
		codeTabBtn.classList.toggle('is-active', !showDiagram);
		diagramViewport.classList.toggle('is-hidden', !showDiagram);
		codePre.classList.toggle('is-hidden', showDiagram);
		zoomGroup.classList.toggle('is-hidden', !showDiagram || !renderedSvgMarkup);
	}

	/** Applies the active zoom level to the rendered SVG while allowing horizontal/vertical scrolling. */
	function applyZoom(): void {
		zoomResetBtn.textContent = `${Math.round(currentZoom * 100)}%`;
		const svg = diagramCanvas.querySelector<SVGSVGElement>('svg');
		if (!svg) {
			return;
		}
		if (currentZoom === 1) {
			svg.style.width = '';
			svg.style.maxWidth = '100%';
			return;
		}
		if (!baseSvgWidthPx) {
			const rect = svg.getBoundingClientRect();
			const viewBoxWidth = svg.viewBox?.baseVal?.width;
			baseSvgWidthPx =
				rect.width > 0 ? rect.width : viewBoxWidth && viewBoxWidth > 0 ? viewBoxWidth : 360;
		}
		svg.style.maxWidth = 'none';
		svg.style.width = `${Math.round(baseSvgWidthPx * currentZoom)}px`;
	}

	/** Binds a header copy button with temporary `Copied` checkmark feedback. */
	function bindCopyButton(btn: HTMLButtonElement, defaultLabel: string, getText: () => string): void {
		let resetTimer: number | undefined;
		btn.addEventListener('click', () => {
			const text = getText();
			if (!text) {
				return;
			}
			void copyText(text).then((ok) => {
				if (!ok) {
					return;
				}
				btn.classList.add('is-copied');
				btn.replaceChildren();
				if (icons.check) {
					btn.insertAdjacentHTML('beforeend', icons.check);
				}
				const done = document.createElement('span');
				done.textContent = 'Copied';
				btn.appendChild(done);

				if (resetTimer !== undefined) {
					window.clearTimeout(resetTimer);
				}
				resetTimer = window.setTimeout(() => {
					btn.classList.remove('is-copied');
					btn.replaceChildren();
					btn.textContent = defaultLabel;
					resetTimer = undefined;
				}, 1500);
			});
		});
	}

	diagramTabBtn.addEventListener('click', () => setViewMode('diagram'));
	codeTabBtn.addEventListener('click', () => setViewMode('code'));
	zoomOutBtn.addEventListener('click', () => {
		currentZoom = Math.max(MIN_ZOOM, Number((currentZoom - ZOOM_STEP).toFixed(2)));
		applyZoom();
	});
	zoomInBtn.addEventListener('click', () => {
		currentZoom = Math.min(MAX_ZOOM, Number((currentZoom + ZOOM_STEP).toFixed(2)));
		applyZoom();
	});
	zoomResetBtn.addEventListener('click', () => {
		currentZoom = 1;
		applyZoom();
	});

	bindCopyButton(copySourceBtn, 'Copy', () => options.code);
	bindCopyButton(copySvgBtn, 'SVG', () => renderedSvgMarkup);

	if (!isClosed) {
		return wrapper;
	}

	/** Lazy-loads Mermaid, renders sanitized SVG into the card, and falls back to source on errors. */
	const renderDiagram = (): void => {
		if (!wrapper.isConnected && renderedSvgMarkup) {
			activeDiagramRefreshers.delete(renderDiagram);
			return;
		}
		const source = options.code.trim();
		if (!source) {
			statusEl.textContent = '';
			setViewMode('code');
			return;
		}

		statusEl.textContent = 'Rendering…';
		void enqueueMermaidRender(async () => {
			const api = await loadMermaidRuntime();
			ensureMermaidThemeInitialized(api);
			renderIdCounter += 1;
			const renderId = `hk-mermaid-${renderIdCounter}`;
			return api.render(renderId, source);
		})
			.then((result) => {
				const safeSvg = parseSafeSvgElement(result.svg);
				if (!safeSvg) {
					throw new Error('Rendered SVG could not be parsed safely.');
				}

				renderedSvgMarkup = result.svg;
				baseSvgWidthPx = undefined;
				diagramCanvas.replaceChildren(safeSvg);
				result.bindFunctions?.(diagramCanvas);
				errorBanner.classList.add('is-hidden');
				statusEl.textContent = '';
				copySvgBtn.classList.remove('is-hidden');
				diagramTabBtn.disabled = false;
				setViewMode(activeMode);
				applyZoom();
			})
			.catch((error: unknown) => {
				statusEl.textContent = 'Syntax error';
				errorBanner.textContent = `Could not render Mermaid diagram: ${formatMermaidError(error)}`;
				errorBanner.classList.remove('is-hidden');
				renderedSvgMarkup = '';
				copySvgBtn.classList.add('is-hidden');
				zoomGroup.classList.add('is-hidden');
				setViewMode('code');
			});
	};

	ensureThemeObserver();
	activeDiagramRefreshers.add(renderDiagram);
	renderDiagram();

	return wrapper;
}
