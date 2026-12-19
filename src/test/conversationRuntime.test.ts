import * as assert from 'assert';
import { ConversationRuntimeRegistry } from '../stateStore/conversationRuntimeRegistry';
import type { ConversationThread } from '../stateStore/conversationStore';

function makeThread(
	id: string,
	messages: ConversationThread['messages'] = []
): ConversationThread {
	const now = Date.now();
	return {
		id,
		title: `Thread ${id}`,
		titleSource: 'default',
		createdAt: now,
		updatedAt: now,
		messageCount: messages.length,
		pinned: false,
		archived: false,
		harnessId: 'claude',
		lastModelId: 'sonnet-4',
		messages,
	};
}

suite('ConversationRuntimeRegistry', () => {
	test('isolates MessageStore, ContextStore, and LineStore per conversationId', () => {
		const registry = new ConversationRuntimeRegistry();
		const rtA = registry.getOrCreate('conv-a');
		const rtB = registry.getOrCreate('conv-b');

		rtA.messageStore.addMessage('Hello from A');
		rtA.contextStore.addItem({
			kind: 'file',
			path: '/repo/a.ts',
			relativePath: 'a.ts',
			displayName: 'a.ts',
			lineCount: 10,
		});
		rtA.lineStore.addChunks([
			{
				id: 'chunk-a',
				fileName: '/repo/a.ts',
				startLine: 1,
				endLine: 3,
				lines: ['line 1', 'line 2', 'line 3'],
				languageId: 'typescript',
			},
		]);

		assert.strictEqual(rtA.messageStore.getMessages().length, 1);
		assert.strictEqual(rtA.contextStore.getItems().length, 1);
		assert.strictEqual(rtA.lineStore.getChunks().length, 1);

		assert.strictEqual(rtB.messageStore.getMessages().length, 0);
		assert.strictEqual(rtB.contextStore.getItems().length, 0);
		assert.strictEqual(rtB.lineStore.getChunks().length, 0);
	});

	test('hydrateMessagesIfNeeded populates once and never overwrites live streaming state', () => {
		const registry = new ConversationRuntimeRegistry();
		const threadA = makeThread('conv-a', [
			{
				id: 'm1',
				role: 'user',
				text: 'First prompt',
				timestamp: 1000,
				status: 'completed',
			},
		]);

		const rt = registry.hydrateMessagesIfNeeded('conv-a', threadA);
		assert.strictEqual(rt.messagesHydrated, true);
		assert.strictEqual(rt.messageStore.getMessages().length, 1);
		assert.strictEqual(rt.selectedHarnessId, 'claude');
		assert.strictEqual(rt.selectedModelId, 'sonnet-4');

		// Simulate live streaming turn appended after initial hydration.
		const placeholder = rt.messageStore.createAssistantPlaceholder({
			harnessId: 'claude',
			turnId: 'turn-1',
		});
		rt.messageStore.appendMessageDelta(placeholder.id, 'text', 'Streaming token...');

		// Re-calling hydrateMessagesIfNeeded with a stale disk snapshot must NOT clobber the live stream.
		registry.hydrateMessagesIfNeeded('conv-a', threadA);
		assert.strictEqual(rt.messageStore.getMessages().length, 2);
		assert.strictEqual(
			rt.messageStore.getMessageById(placeholder.id)?.text,
			'Streaming token...'
		);
	});

	test('getActivityStatus respects deterministic attention priority', () => {
		const registry = new ConversationRuntimeRegistry();
		const rt = registry.getOrCreate('conv-prio');

		assert.strictEqual(registry.getActivityStatus('conv-prio'), 'idle');

		rt.connectionState = 'error';
		assert.strictEqual(registry.getActivityStatus('conv-prio'), 'error');

		rt.connectionState = 'connecting';
		assert.strictEqual(registry.getActivityStatus('conv-prio'), 'connecting');

		rt.activeTurn = { messageId: 'm1', turnId: 't1', harnessId: 'claude' };
		assert.strictEqual(registry.getActivityStatus('conv-prio'), 'streaming');

		rt.pendingQuestions.set('q1', {
			messageId: 'm1',
			request: { requestId: 'q1', questions: [] },
		});
		assert.strictEqual(registry.getActivityStatus('conv-prio'), 'awaiting_question');
		assert.strictEqual(registry.findConversationByQuestionRequestId('q1'), 'conv-prio');

		rt.pendingApprovals.set('a1', {
			messageId: 'm1',
			request: {
				requestId: 'a1',
				kind: 'command',
				title: 'Run tests',
				options: [],
				canModifyInput: false,
			},
		});
		assert.strictEqual(registry.getActivityStatus('conv-prio'), 'awaiting_approval');
		assert.strictEqual(registry.findConversationByApprovalRequestId('a1'), 'conv-prio');
		assert.strictEqual(registry.hasPendingInteraction('conv-prio'), true);
	});

	test('LRU pruning evicts oldest idle runtimes while protecting active, streaming, and context-holding threads', () => {
		const registry = new ConversationRuntimeRegistry({ maxCachedRuntimes: 2 });

		const rt1 = registry.getOrCreate('conv-1');
		rt1.lastAccessedAt = 100;
		const rt2 = registry.getOrCreate('conv-2');
		rt2.lastAccessedAt = 200;
		// Protect conv-1 by marking it streaming.
		rt1.activeTurn = { messageId: 'm1', turnId: 't1', harnessId: 'claude' };

		// Creating conv-3 should evict conv-2 (idle), NOT conv-1 (streaming).
		registry.getOrCreate('conv-3');
		assert.ok(registry.get('conv-1'), 'streaming runtime must not be evicted');
		assert.strictEqual(registry.get('conv-2'), undefined, 'idle runtime should be evicted');
		assert.ok(registry.get('conv-3'));

		// Protect conv-3 as active and conv-4 with pending attached context.
		registry.setActiveConversationId('conv-3');
		const rt4 = registry.getOrCreate('conv-4');
		rt4.contextStore.addItem({
			kind: 'file',
			path: '/repo/x.ts',
			relativePath: 'x.ts',
			displayName: 'x.ts',
			lineCount: 10,
		});
		assert.strictEqual(registry.isEvictable('conv-3'), false);
		assert.strictEqual(registry.isEvictable('conv-4'), false);
	});

	test('nextDeltaSeq and getSyncedDeltaSeqSnapshot track monotonic per-message sequences', () => {
		const registry = new ConversationRuntimeRegistry();
		registry.getOrCreate('conv-seq');

		assert.strictEqual(registry.nextDeltaSeq('conv-seq', 'msg-1'), 1);
		assert.strictEqual(registry.nextDeltaSeq('conv-seq', 'msg-1'), 2);
		assert.strictEqual(registry.nextDeltaSeq('conv-seq', 'msg-2'), 1);

		const snap = registry.getSyncedDeltaSeqSnapshot('conv-seq');
		assert.deepStrictEqual(snap, { 'msg-1': 2, 'msg-2': 1 });
	});

	test('enqueueLifecycle serializes operations per thread without blocking sibling threads', async () => {
		const registry = new ConversationRuntimeRegistry();
		const order: string[] = [];

		const p1 = registry.enqueueLifecycle('conv-lock', async () => {
			order.push('a-start');
			await new Promise((r) => setTimeout(r, 20));
			order.push('a-end');
		});
		const p2 = registry.enqueueLifecycle('conv-lock', async () => {
			order.push('b-start');
			order.push('b-end');
		});

		await Promise.all([p1, p2]);
		assert.deepStrictEqual(order, ['a-start', 'a-end', 'b-start', 'b-end']);
	});

	test('disposeRuntime detaches mutation hooks and clears all thread state', () => {
		const hookCalls: string[] = [];
		const registry = new ConversationRuntimeRegistry({
			createMessageHooks: (conversationId) => ({
				onMessageAdded: (msg) => {
					hookCalls.push(`${conversationId}:${msg.id}`);
				},
			}),
		});

		const rt = registry.getOrCreate('conv-del');
		const msg = rt.messageStore.addMessage('Hello');
		assert.deepStrictEqual(hookCalls, [`conv-del:${msg.id}`]);

		registry.disposeRuntime('conv-del');
		assert.strictEqual(registry.get('conv-del'), undefined);
		assert.strictEqual(rt.messageStore.getMessages().length, 0);

		// Post-dispose mutations on a stale reference must not fire detached persistence hooks.
		rt.messageStore.addMessage('Ghost message');
		assert.strictEqual(hookCalls.length, 1);
	});
});
