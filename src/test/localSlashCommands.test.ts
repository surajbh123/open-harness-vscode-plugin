import * as assert from 'assert';
import {
	isLocalSlashCommandName,
	parseLocalSlashCommand,
	stripEscapedDoubleSlash,
} from '../ui/sidePanel/components/promptInput/localSlashCommands';

suite('Local Slash Commands (/rename & //rename escape)', () => {
	test('parses /rename with inline title arguments and alias /title', () => {
		const parsed = parseLocalSlashCommand('/rename Auth Token Refresh Fix');
		assert.ok(parsed);
		assert.strictEqual(parsed.command.name, 'rename');
		assert.strictEqual(parsed.invokedName, 'rename');
		assert.strictEqual(parsed.args, 'Auth Token Refresh Fix');

		const aliasParsed = parseLocalSlashCommand('  /title   Sprint 14 Audit  ');
		assert.ok(aliasParsed);
		assert.strictEqual(aliasParsed.command.name, 'rename');
		assert.strictEqual(aliasParsed.invokedName, 'title');
		assert.strictEqual(aliasParsed.args, 'Sprint 14 Audit');
	});

	test('parses bare /rename with empty args to trigger interactive input box', () => {
		const bare = parseLocalSlashCommand('/rename');
		assert.ok(bare);
		assert.strictEqual(bare.command.name, 'rename');
		assert.strictEqual(bare.args, '');

		const bareTrailingSpace = parseLocalSlashCommand('/rename   ');
		assert.ok(bareTrailingSpace);
		assert.strictEqual(bareTrailingSpace.args, '');
	});

	test('ignores unknown slash commands and double-slash escapes (//rename)', () => {
		assert.strictEqual(parseLocalSlashCommand('/compact'), null);
		assert.strictEqual(parseLocalSlashCommand('//rename Forward to Harness'), null);
		assert.strictEqual(parseLocalSlashCommand('hello /rename world'), null);
	});

	test('stripEscapedDoubleSlash unescapes //rename and //title while leaving other text intact', () => {
		assert.strictEqual(
			stripEscapedDoubleSlash('//rename Harness Title'),
			'/rename Harness Title'
		);
		assert.strictEqual(stripEscapedDoubleSlash('  //title Foo'), '  /title Foo');
		assert.strictEqual(stripEscapedDoubleSlash('//unknown foo'), '//unknown foo');
		assert.strictEqual(stripEscapedDoubleSlash('/rename Local'), '/rename Local');
	});

	test('isLocalSlashCommandName detects collisions with or without leading slash', () => {
		assert.strictEqual(isLocalSlashCommandName('rename'), true);
		assert.strictEqual(isLocalSlashCommandName('/RENAME'), true);
		assert.strictEqual(isLocalSlashCommandName('/title'), true);
		assert.strictEqual(isLocalSlashCommandName('/compact'), false);
	});
});
