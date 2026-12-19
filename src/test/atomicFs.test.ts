import * as assert from 'assert';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import {
	computeDirectorySizeBytes,
	deleteDirectoryIfExists,
	readJsonSafe,
	withAdvisoryFileLock,
	writeFileAtomic,
} from '../stateStore/storage/atomicFs';
import { PathLockManager } from '../stateStore/storage/pathLockManager';

suite('atomicFs & PathLockManager', () => {
	let tempRoot: string;

	setup(async () => {
		tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'zolari-atomicfs-test-'));
	});

	teardown(async () => {
		await deleteDirectoryIfExists(tempRoot);
	});

	test('writeFileAtomic writes content cleanly and leaves no orphan .tmp files', async () => {
		const target = path.join(tempRoot, 'nested', 'index.json');
		await writeFileAtomic(target, JSON.stringify({ ok: true }));

		const parsed = await readJsonSafe<{ ok: boolean }>(target);
		assert.deepStrictEqual(parsed, { ok: true });

		const entries = await fs.readdir(path.dirname(target));
		assert.deepStrictEqual(entries, ['index.json']);
	});

	test('readJsonSafe quarantines corrupt JSON into .corrupt/ directory', async () => {
		const target = path.join(tempRoot, 'conversations', 'broken-thread.json');
		const corruptDir = path.join(tempRoot, 'conversations', '.corrupt');
		await writeFileAtomic(target, '{ "unterminated": ');

		const result = await readJsonSafe(target, {
			quarantineOnCorrupt: true,
			corruptDirPath: corruptDir,
		});
		assert.strictEqual(result, undefined);

		const backups = await fs.readdir(corruptDir);
		assert.strictEqual(backups.length, 1);
		assert.ok(backups[0].endsWith('.bak'));
	});

	test('withAdvisoryFileLock serializes access and reclaims stale lockfiles', async () => {
		const lockPath = path.join(tempRoot, 'conversations', '.index.lock');
		const order: string[] = [];

		const p1 = withAdvisoryFileLock(lockPath, async () => {
			order.push('start-1');
			await new Promise((resolve) => setTimeout(resolve, 60));
			order.push('end-1');
		});
		const p2 = withAdvisoryFileLock(lockPath, async () => {
			order.push('start-2');
			await new Promise((resolve) => setTimeout(resolve, 20));
			order.push('end-2');
		});
		await Promise.all([p1, p2]);
		// Mutual exclusion guarantees tasks never interleave regardless of which acquires first.
		const validOrders = [
			['start-1', 'end-1', 'start-2', 'end-2'],
			['start-2', 'end-2', 'start-1', 'end-1'],
		];
		assert.ok(
			validOrders.some((expected) => JSON.stringify(expected) === JSON.stringify(order)),
			`expected non-interleaved order, got ${JSON.stringify(order)}`
		);

		// Seed a stale lockfile and verify reclamation when staleMs is exceeded.
		await writeFileAtomic(lockPath, JSON.stringify({ pid: 999999, acquiredAt: 0 }));
		const past = new Date(Date.now() - 60_000);
		await fs.utimes(lockPath, past, past);

		const reclaimed = await withAdvisoryFileLock(
			lockPath,
			async () => 'reclaimed',
			{ staleMs: 50, timeoutMs: 1_000, retryDelayMs: 10 }
		);
		assert.strictEqual(reclaimed, 'reclaimed');
	});

	test('PathLockManager serializes same-key tasks in FIFO order', async () => {
		const locks = new PathLockManager();
		const events: number[] = [];

		await Promise.all([
			locks.runExclusive('file-a', async () => {
				await new Promise((resolve) => setTimeout(resolve, 30));
				events.push(1);
			}),
			locks.runExclusive('file-a', async () => {
				events.push(2);
			}),
			locks.runExclusive('file-a', async () => {
				events.push(3);
			}),
		]);
		await locks.waitForAll();
		assert.deepStrictEqual(events, [1, 2, 3]);
		assert.strictEqual(locks.getActiveCount(), 0);
	});

	test('computeDirectorySizeBytes sums nested files accurately', async () => {
		await writeFileAtomic(path.join(tempRoot, 'a.txt'), '12345');
		await writeFileAtomic(path.join(tempRoot, 'sub', 'b.txt'), '6789012345');
		const bytes = await computeDirectorySizeBytes(tempRoot);
		assert.strictEqual(bytes, 15);
	});
});
