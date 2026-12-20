import * as assert from 'assert';
import type * as vscode from 'vscode';
import {
	ConversationSearchIndex,
	type SearchIndexConversationStore,
} from '../stateStore/conversationSearchIndex';
import type { ChatMessage } from '../stateStore/messageTypes';
import type {
	ConversationChangeEvent,
	ConversationThreadMetadataV2,
} from '../stateStore/storage/storageTypes';
import {
	ConversationSearchService,
	computeHighlightRanges,
	extractMatchSnippet,
} from '../ui/sidePanel/conversationSearchService';

class MockConversationStore implements SearchIndexConversationStore {
	private readonly listeners = new Set<(e: ConversationChangeEvent) => unknown>();
	public readonly metaById = new Map<string, ConversationThreadMetadataV2>();
	public readonly messagesById = new Map<string, ChatMessage[]>();
	public onLoadThread?: (threadId: string) => Promise<void> | void;

	public readonly onDidChange: vscode.Event<ConversationChangeEvent> = (listener) => {
		this.listeners.add(listener);
		return {
			dispose: () => {
				this.listeners.delete(listener);
			},
		};
	};

	public emit(event: ConversationChangeEvent): void {
		for (const listener of [...this.listeners]) {
			listener(event);
		}
	}

	public async initialize(): Promise<void> {
		return;
	}

	public listThreadMetadata(options?: {
		includeArchived?: boolean;
	}): readonly ConversationThreadMetadataV2[] {
		return [...this.metaById.values()].filter((m) => options?.includeArchived || !m.archived);
	}

	public getThreadMetadata(threadId: string): ConversationThreadMetadataV2 | undefined {
		return this.metaById.get(threadId);
	}

	public async loadThread(threadId: string): Promise<{ messages: ChatMessage[] } | undefined> {
		if (this.onLoadThread) {
			await this.onLoadThread(threadId);
		}
		const messages = this.messagesById.get(threadId);
		return messages ? { messages } : undefined;
	}
}

function makeMeta(
	id: string,
	title: string,
	overrides: Partial<ConversationThreadMetadataV2> = {}
): ConversationThreadMetadataV2 {
	return {
		id,
		title,
		titleSource: 'auto',
		createdAt: 1_000,
		updatedAt: 2_000,
		messageCount: 1,
		pinned: false,
		archived: false,
		...overrides,
	};
}

function makeMsg(
	id: string,
	role: 'user' | 'assistant' | 'system',
	text: string,
	overrides: Partial<ChatMessage> = {}
): ChatMessage {
	return {
		id,
		role,
		text,
		timestamp: 1_500,
		...overrides,
	};
}

suite('Conversation Search Index & Service', () => {
	test('ranks exact title > title substring > message body > harness/file metadata', async () => {
		const store = new MockConversationStore();
		store.metaById.set('t1', makeMeta('t1', 'Auth', { updatedAt: 1000 }));
		store.messagesById.set('t1', [makeMsg('m1', 'user', 'hello')]);

		store.metaById.set('t2', makeMeta('t2', 'Debug Auth Flow', { updatedAt: 2000 }));
		store.messagesById.set('t2', [makeMsg('m2', 'user', 'fix login')]);

		store.metaById.set('t3', makeMeta('t3', 'Session Cleanup', { updatedAt: 3000 }));
		store.messagesById.set('t3', [
			makeMsg('m3', 'user', 'Why does the Auth token expire early?'),
		]);

		store.metaById.set(
			't4',
			makeMeta('t4', 'Sidebar Styling', { updatedAt: 4000, harnessId: 'claude-code' })
		);
		store.messagesById.set('t4', [
			makeMsg('m4', 'user', 'Check css', {
				references: [
					{
						id: 'ref-1',
						kind: 'file',
						path: 'src/auth/guard.ts',
						relativePath: 'src/auth/guard.ts',
						displayName: 'guard.ts',
						lineCount: 42,
					},
				],
			}),
		]);

		const index = new ConversationSearchIndex(store, {
			resolveHarnessDisplayName: (id) => (id === 'claude-code' ? 'Claude Code' : id),
		});
		const service = new ConversationSearchService(index, store);

		const result = await service.search('auth');
		assert.deepStrictEqual(
			result.hits.map((h) => h.conversationId),
			['t1', 't2', 't3', 't4']
		);
		assert.ok(result.hits[2].matchedSnippet);
		assert.strictEqual(result.hits[3].matchedFile, 'src/auth/guard.ts');

		// Harness display-name search works via injected callback without src/harness/ import.
		const harnessResult = await service.search('claude');
		assert.deepStrictEqual(
			harnessResult.hits.map((h) => h.conversationId),
			['t4']
		);
		index.dispose();
	});

	test('handles Turkish dotted İ case-folding length drift in highlight ranges', () => {
		// 'İ'.toLowerCase() === 'i\u0307' (1 code unit -> 2 code units)
		const text = 'İstanbul Auth Fix';
		const ranges = computeHighlightRanges(text, 'auth', ['auth']);
		assert.strictEqual(ranges.length, 1);
		assert.strictEqual(text.slice(ranges[0].start, ranges[0].end), 'Auth');

		const snippet = extractMatchSnippet('m1', 'user', text, 'auth', ['auth']);
		assert.strictEqual(
			snippet.text.slice(snippet.highlights[0].start, snippet.highlights[0].end),
			'Auth'
		);
	});

	test('enforces global RAM cap by evicting oldest thread bodies while retaining titles', async () => {
		const store = new MockConversationStore();
		store.metaById.set('old', makeMeta('old', 'Old Thread', { updatedAt: 1000 }));
		store.messagesById.set('old', [makeMsg('m-old', 'user', 'alpha '.repeat(200))]);

		store.metaById.set('new', makeMeta('new', 'New Thread', { updatedAt: 5000 }));
		store.messagesById.set('new', [makeMsg('m-new', 'user', 'beta '.repeat(200))]);

		// Tiny cap (3000 bytes) fits only one thread's body.
		const index = new ConversationSearchIndex(store, { maxTotalBytes: 3000 });
		const service = new ConversationSearchService(index, store);

		const betaRes = await service.search('beta');
		assert.deepStrictEqual(
			betaRes.hits.map((h) => h.conversationId),
			['new']
		);
		assert.ok(index.getEstimatedBodyBytes() <= 3000);

		// Old thread title is still searchable even after its body was evicted.
		const titleRes = await service.search('Old Thread');
		assert.deepStrictEqual(
			titleRes.hits.map((h) => h.conversationId),
			['old']
		);
		index.dispose();
	});

	test('prevents ghost search hits when a thread is deleted mid-cold-build', async () => {
		const store = new MockConversationStore();
		store.metaById.set('keep', makeMeta('keep', 'Keep Me', { updatedAt: 2000 }));
		store.messagesById.set('keep', [makeMsg('m1', 'user', 'shared keyword')]);

		store.metaById.set('gone', makeMeta('gone', 'Delete Me', { updatedAt: 3000 }));
		store.messagesById.set('gone', [makeMsg('m2', 'user', 'shared keyword')]);

		const index = new ConversationSearchIndex(store);
		store.onLoadThread = async (threadId) => {
			if (threadId === 'gone') {
				store.metaById.delete('gone');
				store.messagesById.delete('gone');
				store.emit({ kind: 'deleted', conversationId: 'gone' });
			}
		};

		const service = new ConversationSearchService(index, store);
		const res = await service.search('shared keyword');
		assert.deepStrictEqual(
			res.hits.map((h) => h.conversationId),
			['keep']
		);
		index.dispose();
	});

	test('excludes system switch divider messages from indexed body search', async () => {
		const store = new MockConversationStore();
		store.metaById.set('t1', makeMeta('t1', 'Chat', { updatedAt: 2000 }));
		store.messagesById.set('t1', [
			makeMsg('sys1', 'system', 'Switched to SecretDividerToken'),
			makeMsg('u1', 'user', 'Normal user message'),
		]);

		const index = new ConversationSearchIndex(store);
		const service = new ConversationSearchService(index, store);
		const res = await service.search('SecretDividerToken');
		assert.strictEqual(res.hits.length, 0);
		index.dispose();
	});
});
