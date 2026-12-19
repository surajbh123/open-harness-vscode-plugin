/**
 * Canonical VS Code Webview API wrapper shared across all side-panel webview bundles
 * (`topBar`, `bookmarks`, `conversationHistory`, `promptInput`).
 *
 * Lives under `components/shared/client/` so `tsconfig.json` excludes it from extension-host
 * compilation while `tsconfig.webview.json` compiles all webview bundles against one
 * identical `Window.__hkVsCodeApi` declaration (preventing `TS2717` conflicts).
 */

/** Typed handle for VS Code's webview messaging and state persistence API. */
export interface VsCodeWebviewApi<TMessage = unknown, TState = unknown> {
	postMessage(message: TMessage): void;
	getState(): TState | undefined;
	setState(state: TState): TState;
}

declare function acquireVsCodeApi<TMessage = unknown, TState = unknown>(): VsCodeWebviewApi<
	TMessage,
	TState
>;

declare global {
	interface Window {
		__hkVsCodeApi?: VsCodeWebviewApi<unknown, unknown>;
	}
}

/**
 * Returns the singleton VS Code webview API instance for this panel, acquiring and caching
 * it on `window.__hkVsCodeApi` on first call.
 */
export function getVsCodeApi<TMessage = unknown, TState = unknown>(): VsCodeWebviewApi<
	TMessage,
	TState
> {
	if (!window.__hkVsCodeApi) {
		window.__hkVsCodeApi = acquireVsCodeApi<unknown, unknown>();
	}
	return window.__hkVsCodeApi as VsCodeWebviewApi<TMessage, TState>;
}
