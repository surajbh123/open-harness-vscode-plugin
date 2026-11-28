export interface SelectedLineChunk {
	fileName: string;
	startLine: number;
	endLine: number;
	lines: string[];
}

export class LineStore {
	private readonly storedChunks: SelectedLineChunk[] = [];

	public addChunks(chunks: SelectedLineChunk[]): number {
		this.storedChunks.push(...chunks);
		return this.storedChunks.length;
	}

	public getChunks(): readonly SelectedLineChunk[] {
		return [...this.storedChunks];
	}

	public clearChunks(): void {
		this.storedChunks.length = 0;
	}
}
