import * as crypto from 'crypto';
import { LOG_SCOPES } from '../../constants';
import { logger } from '../../utils/logger/logger';
import type { SelectedLineChunk } from '../lineStore';
import {
	ContextReference,
	FileContextReference,
	FolderContextReference,
	ImageContextReference,
	LinesContextReference,
	extractSnippetPreview,
	getContextDedupeKey,
	getFileBaseName,
} from './contextTypes';

/** Input payload accepted by {@link ContextStore.addItem} before ID assignment. */
export type NewContextReference =
	| Omit<FolderContextReference, 'id'>
	| Omit<FileContextReference, 'id'>
	| Omit<LinesContextReference, 'id'>
	| Omit<ImageContextReference, 'id'>;

/** Creates a defensive clone of a {@link ContextReference} so callers cannot mutate store state. */
function cloneContextReference(item: ContextReference): ContextReference {
	if (item.kind === 'lines') {
		return {
			...item,
			lines: [...item.lines],
		};
	}
	return { ...item };
}

/**
 * Session-scoped store holding all pending context references (folders, files, and
 * line ranges) attached to the chat composer, with canonical key deduplication.
 */
export class ContextStore {
	/** Ordered list of attached context items in insertion order. */
	private readonly items: ContextReference[] = [];

	/** Maps canonical deduplication keys to item IDs for O(1) duplicate detection. */
	private readonly dedupeIndex = new Map<string, string>();

	/**
	 * Adds a context reference to the store, returning the existing item when an
	 * identical folder, file, or line range is already attached.
	 *
	 * @example
	 * const ref = contextStore.addItem({
	 * 	kind: 'file',
	 * 	path: '/repo/src/client.ts',
	 * 	relativePath: 'src/client.ts',
	 * 	displayName: 'client.ts',
	 * 	lineCount: 120,
	 * });
	 */
	public addItem(input: NewContextReference, preferredId?: string): ContextReference {
		const key = getContextDedupeKey(input);
		const existingId = this.dedupeIndex.get(key);
		if (existingId) {
			const existing = this.items.find((entry) => entry.id === existingId);
			if (existing) {
				return cloneContextReference(existing);
			}
		}

		const id = preferredId || crypto.randomUUID();
		const created: ContextReference =
			input.kind === 'lines'
				? {
						...input,
						id,
						lines: [...input.lines],
					}
				: {
						...input,
						id,
					};

		this.items.push(created);
		this.dedupeIndex.set(key, id);
		logger.debug(LOG_SCOPES.CONTEXT_STORE, 'Attached context item', () => ({
			id: created.id,
			kind: created.kind,
			relativePath: created.relativePath,
		}));
		return cloneContextReference(created);
	}

	/** Appends multiple context references, deduplicating each entry, and returns the resulting items. */
	public addItems(inputs: readonly NewContextReference[]): ContextReference[] {
		return inputs.map((input) => this.addItem(input));
	}

	/** Converts legacy {@link SelectedLineChunk} entries into `lines` context references and adds them. */
	public addLineChunks(
		chunks: readonly SelectedLineChunk[],
		toRelativePath?: (absolutePath: string) => string
	): LinesContextReference[] {
		const added: LinesContextReference[] = [];
		for (const chunk of chunks) {
			const displayName = getFileBaseName(chunk.fileName);
			const relativePath = toRelativePath
				? toRelativePath(chunk.fileName)
				: displayName;
			const lineCount = Math.max(1, chunk.endLine - chunk.startLine + 1);
			const ref = this.addItem(
				{
					kind: 'lines',
					path: chunk.fileName,
					relativePath,
					displayName,
					startLine: chunk.startLine,
					endLine: chunk.endLine,
					lineCount,
					lines: [...chunk.lines],
					snippetPreview: extractSnippetPreview(chunk.lines, chunk.note),
					...(chunk.languageId ? { languageId: chunk.languageId } : {}),
					...(chunk.note ? { note: chunk.note } : {}),
				},
				chunk.id
			);
			if (ref.kind === 'lines') {
				added.push(ref);
			}
		}
		return added;
	}

	/** Removes a stored context reference by its ID and returns whether an entry was removed. */
	public removeItem(itemId: string): boolean {
		const index = this.items.findIndex((entry) => entry.id === itemId);
		if (index === -1) {
			return false;
		}
		const [removed] = this.items.splice(index, 1);
		this.dedupeIndex.delete(getContextDedupeKey(removed));
		return true;
	}

	/** Finds a single attached context reference by ID, returning a defensive copy if found. */
	public getItem(itemId: string): ContextReference | undefined {
		const match = this.items.find((entry) => entry.id === itemId);
		return match ? cloneContextReference(match) : undefined;
	}

	/** Returns defensive copies of all pending context references in insertion order. */
	public getItems(): readonly ContextReference[] {
		return this.items.map(cloneContextReference);
	}

	/** Checks whether an item matching the given canonical deduplication key is already attached. */
	public hasKey(key: string): boolean {
		return this.dedupeIndex.has(key);
	}

	/** Removes all pending context references from the store and returns the removed count. */
	public clearItems(): number {
		const count = this.items.length;
		this.items.length = 0;
		this.dedupeIndex.clear();
		return count;
	}

	/** Extracts legacy {@link SelectedLineChunk} views for all `lines` items currently in the store. */
	public toLineChunks(): SelectedLineChunk[] {
		return this.items
			.filter((item): item is LinesContextReference => item.kind === 'lines')
			.map((item) => ({
				id: item.id,
				fileName: item.path,
				startLine: item.startLine,
				endLine: item.endLine,
				lines: [...item.lines],
				...(item.languageId ? { languageId: item.languageId } : {}),
				...(item.note ? { note: item.note } : {}),
			}));
	}
}
