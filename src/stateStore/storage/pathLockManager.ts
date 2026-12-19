/**
 * Per-path FIFO async mutex manager that serializes concurrent file writes and deletes
 * targeting the same path while allowing independent files to proceed in parallel.
 */
export class PathLockManager {
	private readonly queues = new Map<string, Promise<void>>();

	/** Executes `task` exclusively for `key`, queuing behind any earlier in-flight work for the same key. */
	public async runExclusive<T>(key: string, task: () => Promise<T>): Promise<T> {
		const previous = this.queues.get(key) ?? Promise.resolve();
		let releaseCurrent!: () => void;
		const currentTail = new Promise<void>((resolve) => {
			releaseCurrent = resolve;
		});
		const chainedTail = previous.then(() => currentTail);
		this.queues.set(key, chainedTail);

		await previous;
		try {
			return await task();
		} finally {
			releaseCurrent();
			if (this.queues.get(key) === chainedTail) {
				this.queues.delete(key);
			}
		}
	}

	/** Returns the number of path keys currently holding or waiting on a lock. */
	public getActiveCount(): number {
		return this.queues.size;
	}

	/** Waits for all currently queued operations across every key to settle. */
	public async waitForAll(): Promise<void> {
		while (this.queues.size > 0) {
			const pending = Array.from(this.queues.values());
			await Promise.allSettled(pending);
		}
	}
}
