import * as vscode from 'vscode';
import type {
	BookmarksExtensionToWebviewMessage,
	BookmarksWebviewToExtensionMessage,
} from '../../../ui/sidePanel/components/bookmarks';
import type {
	ConversationHistoryExtensionToWebviewMessage,
	ConversationHistoryWebviewToExtensionMessage,
} from '../../../ui/sidePanel/components/conversationHistory';
import type {
	ExtensionToWebviewMessage,
	WebviewToExtensionMessage,
} from '../../../ui/sidePanel/components/promptInput';
import type {
	TopBarExtensionToWebviewMessage,
	TopBarWebviewToExtensionMessage,
} from '../../../ui/sidePanel/components/topBar';

/** Union of all inbound messages accepted by `ZolariSidePanelProvider`. */
export type AnyWebviewToHostMessage =
	| WebviewToExtensionMessage
	| TopBarWebviewToExtensionMessage
	| BookmarksWebviewToExtensionMessage
	| ConversationHistoryWebviewToExtensionMessage;

/** Union of all outbound messages posted by `ZolariSidePanelProvider`. */
export type AnyHostToWebviewMessage =
	| ExtensionToWebviewMessage
	| TopBarExtensionToWebviewMessage
	| BookmarksExtensionToWebviewMessage
	| ConversationHistoryExtensionToWebviewMessage;

/** Pending waiter registered against outbound host-to-webview messages. */
interface MessageWaiter {
	fromIndex: number;
	predicate: (message: AnyHostToWebviewMessage) => boolean;
	resolve: (message: AnyHostToWebviewMessage) => void;
	reject: (error: Error) => void;
	timer: NodeJS.Timeout;
}

/** Simulated `vscode.WebviewView` bridge capturing outbound IPC and injecting inbound webview messages. */
export interface TestWebviewBridge {
	readonly webviewView: vscode.WebviewView;
	readonly received: AnyHostToWebviewMessage[];
	/** Returns the current outbound message cursor for subsequent `waitForMessage` calls. */
	mark: () => number;
	/** Injects a webview-to-host message into the provider's `onDidReceiveMessage` listener. */
	sendToHost: (message: AnyWebviewToHostMessage) => void;
	/** Waits until an outbound host-to-webview message matching `predicate` arrives at or after `fromIndex`. */
	waitForMessage: <T extends AnyHostToWebviewMessage>(
		predicate: (message: AnyHostToWebviewMessage) => message is T,
		timeoutMs: number,
		fromIndex?: number,
		label?: string
	) => Promise<T>;
	/** Disposes emitters and rejects any pending waiters. */
	dispose: () => void;
}

/** Builds a mock `vscode.WebviewView` wired to record outbound IPC and dispatch inbound messages. */
export function createTestWebviewBridge(): TestWebviewBridge {
	const received: AnyHostToWebviewMessage[] = [];
	const waiters = new Set<MessageWaiter>();
	const receiveEmitter = new vscode.EventEmitter<AnyWebviewToHostMessage>();
	const disposeEmitter = new vscode.EventEmitter<void>();
	const visibilityEmitter = new vscode.EventEmitter<void>();

	const notifyWaiters = (): void => {
		for (const waiter of [...waiters]) {
			for (let idx = waiter.fromIndex; idx < received.length; idx += 1) {
				const candidate = received[idx];
				if (waiter.predicate(candidate)) {
					clearTimeout(waiter.timer);
					waiters.delete(waiter);
					waiter.resolve(candidate);
					break;
				}
			}
		}
	};

	const webview = {
		options: {} as vscode.WebviewOptions,
		html: '',
		cspSource: 'https://test-csp-source',
		asWebviewUri: (uri: vscode.Uri) => uri,
		onDidReceiveMessage: receiveEmitter.event,
		postMessage: async (message: AnyHostToWebviewMessage): Promise<boolean> => {
			received.push(message);
			notifyWaiters();
			return true;
		},
	} as unknown as vscode.Webview;

	const webviewView = {
		viewType: 'Zolari.sidePanelView',
		webview,
		visible: true,
		onDidDispose: disposeEmitter.event,
		onDidChangeVisibility: visibilityEmitter.event,
		show: () => undefined,
	} as unknown as vscode.WebviewView;

	const waitForMessage = <T extends AnyHostToWebviewMessage>(
		predicate: (message: AnyHostToWebviewMessage) => message is T,
		timeoutMs: number,
		fromIndex = 0,
		label = 'expected webview message'
	): Promise<T> => {
		for (let idx = fromIndex; idx < received.length; idx += 1) {
			const candidate = received[idx];
			if (predicate(candidate)) {
				return Promise.resolve(candidate);
			}
		}

		return new Promise<T>((resolve, reject) => {
			const timer = setTimeout(() => {
				waiters.delete(waiter);
				const recentTypes = received
					.slice(Math.max(0, received.length - 10))
					.map((msg) => msg.type)
					.join(', ');
				reject(
					new Error(
						`Timed out after ${timeoutMs}ms waiting for ${label}. Recent messages: [${recentTypes}]`
					)
				);
			}, timeoutMs);

			const waiter: MessageWaiter = {
				fromIndex,
				predicate,
				resolve: (msg) => resolve(msg as T),
				reject,
				timer,
			};
			waiters.add(waiter);
		});
	};

	return {
		webviewView,
		received,
		mark: () => received.length,
		sendToHost: (message: AnyWebviewToHostMessage) => {
			receiveEmitter.fire(message);
		},
		waitForMessage,
		dispose: () => {
			for (const waiter of waiters) {
				clearTimeout(waiter.timer);
				waiter.reject(new Error('Webview bridge disposed while waiting for message.'));
			}
			waiters.clear();
			disposeEmitter.fire();
			receiveEmitter.dispose();
			disposeEmitter.dispose();
			visibilityEmitter.dispose();
		},
	};
}
