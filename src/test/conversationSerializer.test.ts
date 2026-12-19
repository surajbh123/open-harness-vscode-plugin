import * as assert from 'assert';
import {
	buildLastMessagePreview,
	computePrefixHash,
	hydrateChatMessage,
	isSubstantiveMessage,
	normalizeRecoveredMessages,
	parseConversationIndex,
	parseConversationTranscript,
	sanitizeMessageForDisk,
} from '../stateStore/conversationSerializer';
import type { ChatMessage } from '../stateStore/messageTypes';

suite('conversationSerializer', () => {
	test('preserves role: system and systemEvent across sanitize -> hydrate round-trip', () => {
		const systemMsg: ChatMessage = {
			id: 'sys-1',
			role: 'system',
			text: 'Switched to Claude Code (Sonnet)',
			timestamp: 1_700_000_000_000,
			status: 'completed',
			systemEvent: {
				kind: 'harness_switch',
				fromHarnessId: 'codex',
				fromHarnessLabel: 'Codex CLI',
				toHarnessId: 'claude',
				toHarnessLabel: 'Claude Code',
				toModelId: 'claude-sonnet-4',
				syncedTurnCount: 4,
				compactionTier: 0,
			},
		};

		const sanitized = sanitizeMessageForDisk(systemMsg);
		const hydrated = hydrateChatMessage(JSON.parse(JSON.stringify(sanitized)));

		assert.ok(hydrated);
		assert.strictEqual(hydrated.role, 'system');
		assert.strictEqual(isSubstantiveMessage(hydrated), false);
		assert.strictEqual(hydrated.systemEvent?.kind, 'harness_switch');
		assert.strictEqual(hydrated.systemEvent?.toHarnessId, 'claude');
		assert.strictEqual(hydrated.systemEvent?.syncedTurnCount, 4);
		assert.strictEqual(hydrated.systemEvent?.compactionTier, 0);
	});

	test('normalizeRecoveredMessages transitions streaming turns to interrupted and fails active tools', () => {
		const messages: ChatMessage[] = [
			{
				id: 'u-1',
				role: 'user',
				text: 'Hello',
				timestamp: 1000,
				status: 'completed',
			},
			{
				id: 'a-1',
				role: 'assistant',
				text: 'Partial answer',
				timestamp: 2000,
				status: 'streaming',
				toolCalls: [
					{ toolCallId: 't-done', kind: 'read', title: 'Read a.ts', status: 'completed' },
					{ toolCallId: 't-run', kind: 'command', title: 'Run tests', status: 'running' },
					{ toolCallId: 't-pend', kind: 'edit', title: 'Edit b.ts', status: 'pending' },
				],
			},
		];

		const { messages: recovered, recoveredCount } = normalizeRecoveredMessages(messages, 5000);
		assert.strictEqual(recoveredCount, 1);
		assert.strictEqual(recovered[0].status, 'completed');
		assert.strictEqual(recovered[1].status, 'interrupted');
		assert.strictEqual(recovered[1].interruptedReason, 'extension_host_restarted');
		assert.strictEqual(recovered[1].completedAt, 5000);
		assert.strictEqual(recovered[1].durationMs, 3000);
		assert.ok(recovered[1].errorMessage);
		assert.strictEqual(recovered[1].toolCalls?.[0].status, 'completed');
		assert.strictEqual(recovered[1].toolCalls?.[1].status, 'failed');
		assert.strictEqual(recovered[1].toolCalls?.[2].status, 'failed');
	});

	test('sanitizeMessageForDisk strips image previews, redacts secrets, and bounds tool payloads', () => {
		const bigOutput = 'x'.repeat(30_000);
		const msg: ChatMessage = {
			id: 'm-1',
			role: 'assistant',
			text: 'Using key sk-ant-api03-abcdefghijklmnop1234567890',
			timestamp: 1000,
			status: 'completed',
			attachedContext: [
				{
					id: 'img-1',
					kind: 'image',
					path: '/tmp/pic.png',
					relativePath: 'pic.png',
					displayName: 'pic.png',
					mimeType: 'image/png',
					byteLength: 1024,
					sha256: '0123456789abcdef',
					attachmentRelPath: 'thread-1/0123456789abcdef.png',
					dataUrlPreview: 'data:image/png;base64,AAAA',
					webviewUri: 'vscode-webview://fake/pic.png',
				},
			],
			toolCalls: [
				{
					toolCallId: 'tc-1',
					kind: 'command',
					title: 'Run curl',
					status: 'completed',
					input: { cmd: 'curl -H "Authorization: Bearer supersecret_token_1234567890"' },
					output: `\x1b[32m${bigOutput}\x1b[0m`,
				},
			],
		};

		const sanitized = sanitizeMessageForDisk(msg);
		assert.ok(!sanitized.text.includes('sk-ant-api03-'));
		const img = sanitized.attachedContext?.[0];
		assert.ok(img && img.kind === 'image');
		assert.strictEqual(img.dataUrlPreview, undefined);
		assert.strictEqual(img.webviewUri, undefined);
		assert.strictEqual(img.attachmentRelPath, 'thread-1/0123456789abcdef.png');

		const tc = sanitized.toolCalls?.[0];
		assert.ok(tc);
		assert.strictEqual(tc.input, undefined);
		assert.strictEqual(tc.output, undefined);
		assert.ok(tc.inputPreview && !tc.inputPreview.includes('supersecret_token_1234567890'));
		assert.ok(tc.outputPreview && Buffer.byteLength(tc.outputPreview, 'utf8') <= 16 * 1024);
		assert.ok(!tc.outputPreview?.includes('\x1b'));
	});

	test('migrates legacy v1 index and transcript arrays to v2', () => {
		const v1Index = [
			{
				id: 'thread-legacy-1',
				title: 'Legacy Chat',
				createdAt: 100,
				updatedAt: 200,
				inlineMessages: [
					{ id: 'm1', role: 'user', text: 'Hi', timestamp: 150, status: 'completed' },
				],
			},
		];
		const parsedIdx = parseConversationIndex(v1Index, 'thread-legacy-1');
		assert.strictEqual(parsedIdx.ok, true);
		if (parsedIdx.ok) {
			assert.strictEqual(parsedIdx.migrated, true);
			assert.strictEqual(parsedIdx.index.schemaVersion, 2);
			assert.strictEqual(parsedIdx.index.activeConversationId, 'thread-legacy-1');
			assert.strictEqual(parsedIdx.index.threads.length, 1);
			assert.strictEqual(parsedIdx.index.threads[0].messageCount, 1);
			assert.strictEqual(parsedIdx.legacyInlineMessagesByThreadId?.get('thread-legacy-1')?.length, 1);
		}

		const v1Transcript = [
			{ id: 'm1', role: 'user', text: 'Hello', timestamp: 100 },
			{ id: 'm2', role: 'assistant', text: 'World', timestamp: 200, status: 'interrupted' },
		];
		const parsedTx = parseConversationTranscript(v1Transcript, 'thread-legacy-1', 'abc123');
		assert.strictEqual(parsedTx.ok, true);
		if (parsedTx.ok) {
			assert.strictEqual(parsedTx.migrated, true);
			assert.strictEqual(parsedTx.transcript.schemaVersion, 2);
			assert.strictEqual(parsedTx.transcript.messages.length, 2);
			assert.strictEqual(parsedTx.transcript.messages[1].status, 'interrupted');
		}
	});

	test('computePrefixHash is stable across CRLF/LF and buildLastMessagePreview ignores system messages', () => {
		const msgsLf: ChatMessage[] = [
			{ id: '1', role: 'user', text: 'line1\nline2', timestamp: 10, status: 'completed' },
			{ id: '2', role: 'system', text: 'Switched model', timestamp: 20, status: 'completed' },
		];
		const msgsCrlf: ChatMessage[] = [
			{ id: '1', role: 'user', text: 'line1\r\nline2', timestamp: 10, status: 'completed' },
			{ id: '2', role: 'system', text: 'Switched model', timestamp: 20, status: 'completed' },
		];
		assert.strictEqual(computePrefixHash(msgsLf), computePrefixHash(msgsCrlf));
		assert.strictEqual(computePrefixHash(msgsLf).length, 16);
		assert.strictEqual(buildLastMessagePreview(msgsLf), 'line1 line2');
	});
});
