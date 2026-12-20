import type {
	ContextReference,
	ContextSearchCandidate,
	ContextTrigger,
} from '../../../../../../stateStore/context/contextTypes';
import type { PromptOptionValue } from '../../../../../../stateStore/messageTypes';
import type {
	ContextDisplayMode,
	HarnessStateSnapshot,
	PromptInputConfig,
	WebviewToExtensionMessage,
	WorkspaceStorageBannerState,
} from '../../config';
import type { VsCodeWebviewApi as SharedVsCodeWebviewApi } from '../../../shared/client/vscodeApi';

/** Typed handle for VS Code's webview messaging API. */
export type VsCodeWebviewApi<TMessage = WebviewToExtensionMessage> = SharedVsCodeWebviewApi<TMessage>;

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

/** Client-side harness state synchronized from the extension host via `syncHarnessState`. */
export type HarnessClientState = HarnessStateSnapshot;

/** Creates a baseline disconnected {@link HarnessClientState}. */
export function createInitialHarnessClientState(): HarnessClientState {
	return {
		availableHarnesses: [],
		capabilities: {
			midTurnCancel: false,
			midTurnSteer: false,
			dynamicModels: false,
			dynamicModes: false,
			dynamicEffortLevels: false,
			remoteExecution: false,
			imageInput: false,
			audioInput: false,
			contextWindowUsage: false,
		},
		models: [],
		modes: [],
		effortLevels: [],
		slashCommands: [],
		connectionState: 'disconnected',
	};
}

/** Client-side in-memory draft cached per conversation across switches. */
export interface ActiveThreadDraft {
	text: string;
	trackedMentions: TrackedMention[];
	scrollTop: number;
	isPinnedToBottom: boolean;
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
	harness: HarnessClientState;
	openOptionDropdownId: string | null;
	activeConversationId: string | null;
	switchGeneration: number;
	syncedDeltaSeqByMessageId: Map<string, number>;
	draftsByConversationId: Map<string, ActiveThreadDraft>;
	workspaceStorage?: WorkspaceStorageBannerState;
	ephemeralBannerDismissed: boolean;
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
		contextDisplayMode: config.contextDisplayMode ?? 'chips',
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
		harness: createInitialHarnessClientState(),
		openOptionDropdownId: null,
		activeConversationId: null,
		switchGeneration: 0,
		syncedDeltaSeqByMessageId: new Map(),
		draftsByConversationId: new Map(),
		ephemeralBannerDismissed: false,
	};
}
