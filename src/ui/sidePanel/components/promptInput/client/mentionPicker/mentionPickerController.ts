import {
	ContextReference,
	ContextSearchCandidate,
	ContextTrigger,
	formatMentionToken,
} from '../../../../../../stateStore/context/contextTypes';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';
import {
	detectMentionTrigger,
	insertMentionToken,
	reconcileTrackedMentions,
	resolvePendingMentionId,
} from './mentionParser';
import {
	getFlattenedCandidates,
	renderMentionPickerView,
} from './mentionPickerView';

const SEARCH_DEBOUNCE_MS = 60;

/** Public interface for coordinating the floating mention picker with the textarea and host messages. */
export interface MentionPickerController {
	handleInput(): void;
	handleKeyDown(event: KeyboardEvent): boolean;
	handleSearchResults(
		requestId: number,
		trigger: ContextTrigger,
		folders: ContextSearchCandidate[],
		files: ContextSearchCandidate[],
		lines: ContextSearchCandidate[]
	): void;
	handleContextItemAttached(item: ContextReference, pendingMentionId?: string): void;
	closePicker(): void;
}

/**
 * Orchestrates `@`, `@F:`, and `@@` trigger detection, debounced workspace/context
 * search requests, stale-response filtering, keyboard navigation, and inline mention insertion.
 */
export function createMentionPickerController(
	state: ComposerState,
	pickerEl: HTMLElement | null,
	textarea: HTMLTextAreaElement,
	vscode: VsCodeWebviewApi,
	onTextareaMutated: () => void
): MentionPickerController {
	let debounceTimer: number | undefined;
	let pendingMentionSeq = 0;

	/** Re-renders the floating popover DOM from current picker state. */
	function render(): void {
		if (!pickerEl) {
			return;
		}
		renderMentionPickerView(
			pickerEl,
			textarea,
			state,
			(hoveredIndex) => {
				state.picker.activeIndex = hoveredIndex;
				render();
			},
			(candidate) => {
				selectCandidate(candidate);
			}
		);
	}

	/** Closes the floating popover and cancels any pending debounced search request. */
	function closePicker(): void {
		if (debounceTimer !== undefined) {
			window.clearTimeout(debounceTimer);
			debounceTimer = undefined;
		}
		if (!state.picker.isOpen) {
			return;
		}
		state.picker.isOpen = false;
		state.picker.trigger = null;
		state.picker.query = '';
		state.picker.activeIndex = 0;
		state.picker.folders = [];
		state.picker.files = [];
		state.picker.lines = [];
		render();
	}

	/** Posts a debounced `searchContext` request with an incrementing `requestId`. */
	function scheduleSearch(trigger: ContextTrigger, query: string): void {
		if (debounceTimer !== undefined) {
			window.clearTimeout(debounceTimer);
		}
		const requestId = state.picker.requestId + 1;
		state.picker.requestId = requestId;

		debounceTimer = window.setTimeout(() => {
			debounceTimer = undefined;
			vscode.postMessage({
				type: 'searchContext',
				requestId,
				trigger,
				query,
			});
		}, SEARCH_DEBOUNCE_MS);
	}

	/** Inserts the selected candidate into the textarea as a tracked mention and attaches it on the host. */
	function selectCandidate(candidate: ContextSearchCandidate): void {
		const match = {
			trigger: state.picker.trigger ?? '@',
			query: state.picker.query,
			start: state.picker.triggerStart,
			end: state.picker.triggerEnd,
		};

		const tokenLabel = formatMentionToken({
			kind: candidate.kind,
			displayName:
				candidate.kind === 'lines'
					? candidate.relativePath.split('/').pop() || candidate.displayName
					: candidate.displayName,
			relativePath: candidate.relativePath,
			startLine: candidate.startLine,
			endLine: candidate.endLine,
		});

		const pendingMentionId = candidate.contextId
			? undefined
			: `pending-${++pendingMentionSeq}`;
		const tempOrFinalId = candidate.contextId ?? pendingMentionId ?? '';

		state.trackedMentions = insertMentionToken(
			textarea,
			match,
			tokenLabel,
			tempOrFinalId,
			pendingMentionId,
			state.trackedMentions
		);
		state.lastTextareaValue = textarea.value;
		onTextareaMutated();
		closePicker();
		textarea.focus();

		vscode.postMessage({
			type: 'attachContextItem',
			conversationId: state.activeConversationId ?? undefined,
			item: {
				contextId: candidate.contextId,
				kind: candidate.kind,
				path: candidate.path,
				relativePath: candidate.relativePath,
				displayName:
					candidate.kind === 'lines'
						? candidate.relativePath.split('/').pop() || candidate.displayName
						: candidate.displayName,
				startLine: candidate.startLine,
				endLine: candidate.endLine,
				lines: candidate.lines,
				languageId: candidate.languageId,
				note: candidate.note,
			},
			insertInline: true,
			pendingMentionId,
		});
	}

	/** Reconciles tracked mention offsets and opens/updates or closes the floating picker on textarea input. */
	function handleInput(): void {
		const nextValue = textarea.value;
		state.trackedMentions = reconcileTrackedMentions(
			state.lastTextareaValue,
			nextValue,
			state.trackedMentions
		);
		state.lastTextareaValue = nextValue;

		const caret = textarea.selectionStart ?? nextValue.length;
		const match = detectMentionTrigger(nextValue, caret);
		if (!match) {
			closePicker();
			return;
		}

		state.picker.isOpen = true;
		state.picker.trigger = match.trigger;
		state.picker.query = match.query;
		state.picker.triggerStart = match.start;
		state.picker.triggerEnd = match.end;
		render();
		scheduleSearch(match.trigger, match.query);
	}

	/** Handles `ArrowUp`, `ArrowDown`, `Enter`, `Tab`, and `Escape` when the floating picker is open. */
	function handleKeyDown(event: KeyboardEvent): boolean {
		if (!state.picker.isOpen) {
			return false;
		}

		const candidates = getFlattenedCandidates(state);
		if (event.key === 'Escape') {
			event.preventDefault();
			closePicker();
			return true;
		}

		if (event.key === 'ArrowDown') {
			event.preventDefault();
			if (candidates.length > 0) {
				state.picker.activeIndex = (state.picker.activeIndex + 1) % candidates.length;
				render();
			}
			return true;
		}

		if (event.key === 'ArrowUp') {
			event.preventDefault();
			if (candidates.length > 0) {
				state.picker.activeIndex =
					(state.picker.activeIndex - 1 + candidates.length) % candidates.length;
				render();
			}
			return true;
		}

		if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey) {
			if (candidates.length > 0) {
				event.preventDefault();
				const chosen = candidates[state.picker.activeIndex] ?? candidates[0];
				if (chosen) {
					selectCandidate(chosen);
				}
				return true;
			}
			if (event.key === 'Tab') {
				event.preventDefault();
				closePicker();
				return true;
			}
		}

		return false;
	}

	/** Applies search results from the extension host when `requestId` matches the latest request. */
	function handleSearchResults(
		requestId: number,
		trigger: ContextTrigger,
		folders: ContextSearchCandidate[],
		files: ContextSearchCandidate[],
		lines: ContextSearchCandidate[]
	): void {
		if (!state.picker.isOpen || requestId !== state.picker.requestId) {
			return;
		}
		state.picker.trigger = trigger;
		state.picker.folders = folders;
		state.picker.files = files;
		state.picker.lines = lines;
		state.picker.activeIndex = 0;
		render();
	}

	/** Resolves a pending inline mention span's ID once the host confirms attachment. */
	function handleContextItemAttached(
		item: ContextReference,
		pendingMentionId?: string
	): void {
		if (!pendingMentionId) {
			return;
		}
		state.trackedMentions = resolvePendingMentionId(
			state.trackedMentions,
			pendingMentionId,
			item.id
		);
	}

	document.addEventListener('click', (event: MouseEvent) => {
		if (!state.picker.isOpen || !pickerEl) {
			return;
		}
		const target = event.target;
		if (
			target instanceof Node &&
			!pickerEl.contains(target) &&
			target !== textarea
		) {
			closePicker();
		}
	});

	return {
		handleInput,
		handleKeyDown,
		handleSearchResults,
		handleContextItemAttached,
		closePicker,
	};
}
