import type {
	ContextReference,
	ContextSearchCandidate,
	ContextTrigger,
} from '../../../../../../stateStore/context/contextTypes';
import type { PromptOptionValue } from '../../../../../../stateStore/messageStore';
import type {
	ContextDisplayMode,
	PromptInputConfig,
	WebviewToExtensionMessage,
} from '../../config';

/** Typed handle for VS Code's webview messaging API. */
export interface VsCodeWebviewApi<TMessage = WebviewToExtensionMessage> {
	postMessage(message: TMessage): void;
}

/** Tracked inline mention token inside the prompt textarea, kept in sync across edits. */
export interface TrackedMention {
	/** Temporary or final ID linking the span to an attached `ContextReference`. */
	contextId: string;
	/** Optional pending ID replaced once the host returns the deduplicated `ContextReference.id`. */
	pendingMentionId?: string;
	start: number;
	end: number;
	rawText: string;
}

/** Active floating mention picker session state. */
export interface MentionPickerState {
	isOpen: boolean;
	trigger: ContextTrigger | null;
	query: string;
	/** Start index of the active trigger token (`@`, `@F:`, `@@`) in the textarea. */
	triggerStart: number;
	/** End index (caret position) of the active trigger token in the textarea. */
	triggerEnd: number;
	requestId: number;
	activeIndex: number;
	folders: ContextSearchCandidate[];
	files: ContextSearchCandidate[];
	lines: ContextSearchCandidate[];
}

/** Shared mutable webview state accessed across composer, context tray, mention picker, and messages. */
export interface ComposerState {
	config: PromptInputConfig;
	icons: Readonly<Record<string, string>>;
	optionValues: Record<string, PromptOptionValue>;
	attachedContext: readonly ContextReference[];
	contextDisplayMode: ContextDisplayMode;
	trackedMentions: TrackedMention[];
	lastTextareaValue: string;
	picker: MentionPickerState;
}

/** Creates an initialized {@link ComposerState} from bootstrap config and icon SVG records. */
export function createComposerState(
	config: PromptInputConfig,
	icons: Readonly<Record<string, string>>
): ComposerState {
	return {
		config,
		icons,
		optionValues: {},
		attachedContext: [],
		contextDisplayMode: config.contextDisplayMode ?? 'tray',
		trackedMentions: [],
		lastTextareaValue: '',
		picker: {
			isOpen: false,
			trigger: null,
			query: '',
			triggerStart: 0,
			triggerEnd: 0,
			requestId: 0,
			activeIndex: 0,
			folders: [],
			files: [],
			lines: [],
		},
	};
}
