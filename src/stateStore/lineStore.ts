export interface SelectedLineChunk {
	id: string;
	fileName: string;
	startLine: number;
	endLine: number;
	lines: string[];
	languageId?: string;
	note?: string;
}

export class LineStore {
	/** Holds line chunks captured during the current session in insertion order. */
	private readonly storedChunks: SelectedLineChunk[] = [];

	/** Appends selected line chunks to the store and returns the updated total chunk count. */
	public addChunks(chunks: SelectedLineChunk[]): number {
		this.storedChunks.push(...chunks);
		return this.storedChunks.length;
	}

	/** Removes a stored line chunk by its unique ID and returns whether a matching entry was removed. */
	public removeChunk(chunkId: string): boolean {
		const index = this.storedChunks.findIndex((chunk) => chunk.id === chunkId);
		if (index === -1) {
			return false;
		}
		this.storedChunks.splice(index, 1);
		return true;
	}

	/** Returns a shallow copy of all stored line chunks to prevent external mutation. */
	public getChunks(): readonly SelectedLineChunk[] {
		return [...this.storedChunks];
	}

	/** Removes all stored line chunks from the current session. */
	public clearChunks(): void {
		this.storedChunks.length = 0;
	}
}
