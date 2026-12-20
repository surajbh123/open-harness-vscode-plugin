import * as assert from 'assert';
import {
	DEFAULT_THREAD_TITLE,
	MAX_CONVERSATION_TITLE_LENGTH,
	deriveTitleFromMessage,
	escapeQuickPickCodicons,
	safeSliceCodeUnits,
	sanitizeConversationTitle,
	validateConversationTitle,
} from '../stateStore/conversationTitle';

suite('Conversation Title Sanitization & Slicing', () => {
	test('strips C0/C1 controls, zero-width chars, and BiDi overrides while collapsing whitespace', () => {
		const nasty = '  Auth\u202E\u200B\uFEFF\u0007\n\tToken\u2066   Fix\u0085  ';
		assert.strictEqual(sanitizeConversationTitle(nasty), 'Auth Token Fix');
	});

	test('truncates by Unicode code points without splitting surrogate-pair emoji', () => {
		const emoji = '🚀'.repeat(130);
		const sanitized = sanitizeConversationTitle(emoji);
		assert.strictEqual(Array.from(sanitized).length, MAX_CONVERSATION_TITLE_LENGTH);
		// Every code point must remain intact (no lone surrogates).
		for (const ch of Array.from(sanitized)) {
			assert.strictEqual(ch, '🚀');
		}
	});

	test('validateConversationTitle rejects blank/control-only and >120 code-point titles', () => {
		assert.ok(validateConversationTitle('   \n\t\u200B\u202E  '));
		assert.ok(validateConversationTitle('a'.repeat(MAX_CONVERSATION_TITLE_LENGTH + 1)));
		assert.strictEqual(
			validateConversationTitle('a'.repeat(MAX_CONVERSATION_TITLE_LENGTH)),
			undefined
		);
		assert.strictEqual(validateConversationTitle('Debug OAuth flow 🚀'), undefined);
	});

	test('deriveTitleFromMessage falls back to default title on empty input and appends ellipsis on long text', () => {
		assert.strictEqual(deriveTitleFromMessage('  \u200B\n  '), DEFAULT_THREAD_TITLE);
		const longPrompt = 'Investigate why the refresh token expires unexpectedly after sleeping for two hours';
		const derived = deriveTitleFromMessage(longPrompt);
		assert.ok(derived.endsWith('…'));
		assert.ok(Array.from(derived).length <= 60);
	});

	test('safeSliceCodeUnits avoids splitting surrogate pairs on both start and end boundaries', () => {
		const str = 'ab🚀cd'; // '🚀' occupies UTF-16 indices 2..3
		const startMid = safeSliceCodeUnits(str, 3, 5);
		assert.strictEqual(startMid.start, 2);
		assert.strictEqual(startMid.text, '🚀c');

		const endMid = safeSliceCodeUnits(str, 0, 3);
		assert.strictEqual(endMid.end, 4);
		assert.strictEqual(endMid.text, 'ab🚀');
	});

	test('escapeQuickPickCodicons escapes $(...) tokens so untrusted titles cannot inject icons', () => {
		assert.strictEqual(
			escapeQuickPickCodicons('Fix $(trash) and $(alert) handling'),
			'Fix \\$(trash) and \\$(alert) handling'
		);
	});
});
