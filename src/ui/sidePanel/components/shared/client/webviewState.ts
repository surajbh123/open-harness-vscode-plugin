/**
 * Namespaced VS Code webview state helper (`ZolariWebviewStateV1`) shared across
 * all independent IIFE webview bundles so one component's `vscode.setState()` call
 * never clobbers another component's state slice.
 */

import type { VsCodeWebviewApi } from './vscodeApi';

/** Per-conversation transient composer draft persisted across webview reloads. */
export interface ThreadComposerDraft {
	text: string;
	updatedAt: number;
}

/** Prompt input component state slice stored inside `ZolariWebviewStateV1`. */
export interface PromptInputWebviewStateSlice {
	activeConversationId?: string;
	/** LRU-bounded per-thread draft text map (capped at 20 conversations). */
	draftsByConversationId?: Record<string, ThreadComposerDraft>;
}

/** Conversation history component state slice stored inside `ZolariWebviewStateV1`. */
export interface ConversationHistoryWebviewStateSlice {
	pinnedOnly?: boolean;
	scopeFilter?: 'all' | 'pinned' | 'archived';
	harnessFilter?: string;
	dateRange?: 'any' | 'today' | '7d' | '30d';
}

/** Root versioned webview state envelope stored via `vscode.setState()`. */
export interface ZolariWebviewStateV1 {
	version: 1;
	promptInput?: PromptInputWebviewStateSlice;
	conversationHistory?: ConversationHistoryWebviewStateSlice;
}

/** Supported top-level slice keys inside {@link ZolariWebviewStateV1}. */
export type WebviewStateSliceKey = 'promptInput' | 'conversationHistory';

const MAX_PERSISTED_DRAFTS = 20;

/** Reads and validates the root `ZolariWebviewStateV1` envelope from VS Code webview state. */
export function readWebviewState(
	vscode: VsCodeWebviewApi<unknown, unknown>
): ZolariWebviewStateV1 {
	const raw = vscode.getState();
	if (
		typeof raw === 'object' &&
		raw !== null &&
		(raw as Partial<ZolariWebviewStateV1>).version === 1
	) {
		return raw as ZolariWebviewStateV1;
	}
	return { version: 1 };
}

/**
 * Atomically patches a single named slice of `ZolariWebviewStateV1` while preserving all
 * sibling component slices untouched.
 */
export function patchWebviewStateSlice<K extends WebviewStateSliceKey>(
	vscode: VsCodeWebviewApi<unknown, unknown>,
	sliceKey: K,
	updater: (prev: NonNullable<ZolariWebviewStateV1[K]> | undefined) => ZolariWebviewStateV1[K]
): ZolariWebviewStateV1 {
	const current = readWebviewState(vscode);
	const nextSlice = updater(current[sliceKey]);
	const nextState: ZolariWebviewStateV1 = {
		...current,
		version: 1,
		[sliceKey]: nextSlice,
	};
	vscode.setState(nextState);
	return nextState;
}

/**
 * Updates or clears a single conversation's composer draft inside the `promptInput` slice,
 * enforcing a 20-conversation LRU cap by `updatedAt`.
 */
export function saveConversationDraft(
	vscode: VsCodeWebviewApi<unknown, unknown>,
	conversationId: string,
	text: string
): void {
	if (!conversationId) {
		return;
	}
	patchWebviewStateSlice(vscode, 'promptInput', (prev) => {
		const drafts: Record<string, ThreadComposerDraft> = {
			...(prev?.draftsByConversationId ?? {}),
		};
		if (text.length === 0) {
			delete drafts[conversationId];
		} else {
			drafts[conversationId] = { text, updatedAt: Date.now() };
			const entries = Object.entries(drafts);
			if (entries.length > MAX_PERSISTED_DRAFTS) {
				entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
				const pruned: Record<string, ThreadComposerDraft> = {};
				for (const [id, draft] of entries.slice(0, MAX_PERSISTED_DRAFTS)) {
					pruned[id] = draft;
				}
				return { ...prev, draftsByConversationId: pruned };
			}
		}
		return { ...prev, draftsByConversationId: drafts };
	});
}

/** Reads the saved composer draft text for a conversation ID, or returns `''` if absent. */
export function readConversationDraft(
	vscode: VsCodeWebviewApi<unknown, unknown>,
	conversationId: string
): string {
	if (!conversationId) {
		return '';
	}
	const state = readWebviewState(vscode);
	return state.promptInput?.draftsByConversationId?.[conversationId]?.text ?? '';
}
