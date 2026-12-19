import * as assert from 'assert';
import * as path from 'path';
import {
	assertPathInsideRoot,
	assertUriInsideRoot,
	computeWorkspaceRootsHash,
	detectRasterImageMime,
	isSensitivePath,
	isValidConversationId,
	normalizeWorkspaceRootForHash,
	validateAttachmentFilename,
	validateConversationId,
} from '../stateStore/storage/pathSecurity';

suite('pathSecurity', () => {
	test('accepts valid conversation IDs and rejects traversal / Windows reserved stems', () => {
		assert.strictEqual(isValidConversationId('550e8400-e29b-41d4-a716-446655440000'), true);
		assert.strictEqual(validateConversationId('thread_123-abc'), 'thread_123-abc');

		const invalidIds = [
			'',
			'../escape',
			'..\\escape',
			'a/b',
			'a\\b',
			'-starts-with-dash',
			'con',
			'CON',
			'prn',
			'aux',
			'nul',
			'com1',
			'LPT9',
			'x'.repeat(65),
		];
		for (const id of invalidIds) {
			assert.strictEqual(isValidConversationId(id), false, `expected invalid: ${id}`);
			assert.throws(() => validateConversationId(id), /Invalid conversation ID/);
		}
	});

	test('validates content-addressed attachment filenames', () => {
		assert.strictEqual(validateAttachmentFilename('0123456789abcdef.png'), '0123456789abcdef.png');
		assert.strictEqual(validateAttachmentFilename('deadbeefcafebabe.webp'), 'deadbeefcafebabe.webp');

		for (const bad of [
			'../0123456789abcdef.png',
			'0123456789abcdef.svg',
			'0123456789abcdef.html',
			'0123456789abcde.png',
			'0123456789ABCDEF.png',
		]) {
			assert.throws(() => validateAttachmentFilename(bad), /Invalid attachment filename/);
		}
	});

	test('assertPathInsideRoot blocks parent traversal escapes', () => {
		const root = path.resolve('/tmp/zolari-root');
		const inside = path.join(root, 'conversations', 'abc.json');
		assert.strictEqual(assertPathInsideRoot(root, inside), inside);

		const escaped = path.resolve(root, '..', 'other', 'secret.json');
		assert.throws(() => assertPathInsideRoot(root, escaped), /Path traversal blocked/);
	});

	test('assertUriInsideRoot enforces matching scheme and containment', () => {
		const rootUri = {
			scheme: 'vscode-vfs',
			fsPath: '/repo',
			path: '/repo/storage',
			toString: () => 'vscode-vfs://host/repo/storage',
		};
		const childUri = {
			scheme: 'vscode-vfs',
			fsPath: '/repo/attachments/a.png',
			path: '/repo/storage/attachments/a.png',
			toString: () => 'vscode-vfs://host/repo/storage/attachments/a.png',
		};
		const escapeUri = {
			scheme: 'vscode-vfs',
			fsPath: '/repo/other',
			path: '/repo/storage/../secrets.json',
			toString: () => 'vscode-vfs://host/repo/secrets.json',
		};
		const wrongScheme = {
			scheme: 'file',
			fsPath: '/repo/storage/attachments/a.png',
			path: '/repo/storage/attachments/a.png',
			toString: () => 'file:///repo/storage/attachments/a.png',
		};

		assert.doesNotThrow(() => assertUriInsideRoot(rootUri, childUri));
		assert.throws(() => assertUriInsideRoot(rootUri, escapeUri), /URI traversal blocked/);
		assert.throws(() => assertUriInsideRoot(rootUri, wrongScheme), /URI scheme mismatch/);
	});

	test('computeWorkspaceRootsHash is order-independent and handles empty windows', () => {
		assert.strictEqual(computeWorkspaceRootsHash([]), 'empty-window');
		const h1 = computeWorkspaceRootsHash(['/a/one', '/b/two']);
		const h2 = computeWorkspaceRootsHash(['/b/two', '/a/one']);
		assert.strictEqual(h1, h2);
		assert.strictEqual(h1.length, 16);

		const normalized = normalizeWorkspaceRootForHash({
			scheme: 'vscode-vfs',
			fsPath: '',
			path: '/org/repo/',
			toString: () => 'vscode-vfs://github/org/repo/',
		});
		assert.strictEqual(normalized, 'vscode-vfs://github/org/repo');
	});

	test('detectRasterImageMime verifies magic bytes and rejects SVG/HTML/text', () => {
		const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
		const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);
		const gif = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x00]);
		const webp = Uint8Array.from([
			0x52, 0x49, 0x46, 0x46, 0x12, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
		]);
		const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8');

		assert.strictEqual(detectRasterImageMime(png), 'image/png');
		assert.strictEqual(detectRasterImageMime(jpeg), 'image/jpeg');
		assert.strictEqual(detectRasterImageMime(gif), 'image/gif');
		assert.strictEqual(detectRasterImageMime(webp), 'image/webp');
		assert.strictEqual(detectRasterImageMime(svg), undefined);
		assert.strictEqual(detectRasterImageMime(Uint8Array.from([0x01, 0x02])), undefined);
	});

	test('isSensitivePath detects credential directories', () => {
		assert.strictEqual(isSensitivePath('/home/user/.ssh/id_rsa'), true);
		assert.strictEqual(isSensitivePath('/home/user/.aws/credentials'), true);
		assert.strictEqual(isSensitivePath('/home/user/.gnupg/secring.gpg'), true);
		assert.strictEqual(isSensitivePath('/workspace/project/src/index.ts'), false);
	});
});
