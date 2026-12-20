import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import type { ContentBlock } from '@agentclientprotocol/sdk' with { 'resolution-mode': 'import' };
import type {
	ContextReference,
	FileContextReference,
	FolderContextReference,
	ImageContextMimeType,
	LinesContextReference,
} from '../stateStore/context';
import type { NormalizedTurnInput } from './harnessTypes';
import { generateCollisionSafeNonce } from './conversationHistoryTransfer';

const MAX_INLINE_FILE_BYTES = 32 * 1024;
const MAX_INLINE_PASTED_BYTES = 64 * 1024;
const MAX_FOLDER_DEPTH = 3;
const MAX_FOLDER_ENTRIES = 100;

/** Vendor-neutral local image reference extracted from attached context for path/URI-based harness delivery. */
export interface LocalImageReference {
	/** Canonical absolute filesystem path on disk. */
	path: string;
	/** Workspace-relative POSIX path (or display fallback when outside workspace). */
	relativePath: string;
	/** `file://` URI pointing to the local image file. */
	uri: string;
	displayName: string;
	mimeType: ImageContextMimeType;
	byteLength: number;
}

/**
 * Extracts all attached `image` references that have a local disk path into
 * vendor-neutral {@link LocalImageReference} records (zero base64 payloads).
 */
export function extractLocalImageReferences(
	context: readonly ContextReference[] | undefined
): LocalImageReference[] {
	if (!context || context.length === 0) {
		return [];
	}
	const results: LocalImageReference[] = [];
	for (const item of context) {
		if (item.kind !== 'image' || !item.path || item.missing) {
			continue;
		}
		const resolvedPath = path.resolve(item.path);
		results.push({
			path: resolvedPath,
			relativePath: item.relativePath || item.displayName,
			uri: vscode.Uri.file(resolvedPath).toString(),
			displayName: item.displayName,
			mimeType: item.mimeType,
			byteLength: item.byteLength,
		});
	}
	return results;
}

const IGNORED_DIRECTORY_NAMES = new Set([
	'.git',
	'node_modules',
	'dist',
	'out',
	'.next',
	'.nuxt',
	'build',
	'target',
	'__pycache__',
	'.venv',
]);

/** Maps common VS Code language IDs or file extensions to MIME types for ACP resource blocks. */
function inferMimeType(filePath: string, languageId?: string): string {
	switch (languageId) {
		case 'typescript':
		case 'typescriptreact':
			return 'text/typescript';
		case 'javascript':
		case 'javascriptreact':
			return 'text/javascript';
		case 'json':
		case 'jsonc':
			return 'application/json';
		case 'markdown':
			return 'text/markdown';
		case 'css':
			return 'text/css';
		case 'html':
			return 'text/html';
		case 'python':
			return 'text/x-python';
		case 'yaml':
			return 'text/yaml';
		default:
			break;
	}
	const ext = path.extname(filePath).toLowerCase();
	if (ext === '.ts' || ext === '.tsx') {
		return 'text/typescript';
	}
	if (ext === '.js' || ext === '.jsx' || ext === '.mjs' || ext === '.cjs') {
		return 'text/javascript';
	}
	if (ext === '.json') {
		return 'application/json';
	}
	if (ext === '.md') {
		return 'text/markdown';
	}
	return 'text/plain';
}

/** Escapes special XML characters inside attribute values. */
function escapeXmlAttr(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/"/g, '&quot;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

/** Finds an open VS Code text document matching an absolute filesystem path, if any. */
function findOpenDocument(fsPath: string): vscode.TextDocument | undefined {
	const target = path.resolve(fsPath).toLowerCase();
	return vscode.workspace.textDocuments.find(
		(doc) => doc.uri.scheme === 'file' && path.resolve(doc.uri.fsPath).toLowerCase() === target
	);
}

/** Collects a bounded relative file/folder tree listing for a directory up to depth 3. */
async function collectBoundedFolderListing(rootPath: string): Promise<string[]> {
	const results: string[] = [];

	const walk = async (dirPath: string, relPrefix: string, depth: number): Promise<void> => {
		if (depth > MAX_FOLDER_DEPTH || results.length >= MAX_FOLDER_ENTRIES) {
			return;
		}
		let entries;
		try {
			entries = await fs.readdir(dirPath, { withFileTypes: true });
		} catch {
			return;
		}

		entries.sort((a, b) => a.name.localeCompare(b.name));
		for (const entry of entries) {
			if (results.length >= MAX_FOLDER_ENTRIES) {
				break;
			}
			if (entry.isDirectory() && IGNORED_DIRECTORY_NAMES.has(entry.name)) {
				continue;
			}
			const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
			if (entry.isDirectory()) {
				results.push(`${rel}/`);
				await walk(path.join(dirPath, entry.name), rel, depth + 1);
			} else {
				results.push(rel);
			}
		}
	};

	await walk(rootPath, '', 1);
	return results;
}

/** Reads a pasted text file from an open editor buffer or disk if within the inline byte cap. */
async function readBoundedPastedFileText(fsPath: string): Promise<string | undefined> {
	const openDoc = findOpenDocument(fsPath);
	if (openDoc) {
		const text = openDoc.getText();
		return Buffer.byteLength(text, 'utf8') <= MAX_INLINE_PASTED_BYTES ? text : undefined;
	}
	try {
		const stat = await fs.stat(fsPath);
		if (stat.size > MAX_INLINE_PASTED_BYTES) {
			return undefined;
		}
		return await fs.readFile(fsPath, 'utf8');
	} catch {
		return undefined;
	}
}

/** Builds an ACP `resource` or `resource_link` block for a {@link FileContextReference}. */
async function buildAcpFileBlock(ref: FileContextReference): Promise<ContentBlock> {
	const resolvedPath = path.resolve(ref.path);
	const uri = vscode.Uri.file(resolvedPath).toString();
	const mimeType = inferMimeType(resolvedPath, ref.languageId);

	// Auto-staged large pasted text files are embedded inline up to 64 KB so agents see them immediately.
	if (ref.source === 'pasted') {
		const pastedText = await readBoundedPastedFileText(resolvedPath);
		if (pastedText !== undefined) {
			return {
				type: 'resource',
				resource: {
					uri,
					mimeType,
					text: pastedText,
				},
			};
		}
	}

	// Embed dirty unsaved VS Code editor buffers directly so the agent sees live edits.
	const openDoc = findOpenDocument(resolvedPath);
	if (openDoc?.isDirty) {
		const text = openDoc.getText();
		if (Buffer.byteLength(text, 'utf8') <= MAX_INLINE_FILE_BYTES) {
			return {
				type: 'resource',
				resource: {
					uri,
					mimeType,
					text,
				},
			};
		}
	}

	return {
		type: 'resource_link',
		uri,
		name: ref.displayName,
		title: ref.relativePath || ref.displayName,
		mimeType,
	};
}

/** Builds an embedded ACP `resource` block for a {@link LinesContextReference}. */
function buildAcpLinesBlock(ref: LinesContextReference): ContentBlock {
	const baseUri = vscode.Uri.file(ref.path).toString();
	const rangeFragment =
		ref.startLine === ref.endLine
			? `L${ref.startLine}`
			: `L${ref.startLine}-L${ref.endLine}`;
	const header = ref.note?.trim()
		? `// ${ref.relativePath} (${rangeFragment}) — Note: ${ref.note.trim()}\n`
		: `// ${ref.relativePath} (${rangeFragment})\n`;

	return {
		type: 'resource',
		resource: {
			uri: `${baseUri}#${rangeFragment}`,
			mimeType: inferMimeType(ref.path, ref.languageId),
			text: `${header}${ref.lines.join('\n')}`,
		},
	};
}

/** Builds an embedded ACP `resource` block containing a bounded directory tree listing. */
async function buildAcpFolderBlock(ref: FolderContextReference): Promise<ContentBlock> {
	const entries = await collectBoundedFolderListing(ref.path);
	const truncatedSuffix =
		entries.length >= MAX_FOLDER_ENTRIES ? `\n... (truncated at ${MAX_FOLDER_ENTRIES} entries)` : '';
	const body =
		entries.length > 0
			? `Directory listing for ${ref.relativePath || ref.displayName} (${ref.fileCount} files):\n${entries.join('\n')}${truncatedSuffix}`
			: `Directory ${ref.relativePath || ref.displayName} (${ref.fileCount} files)`;

	return {
		type: 'resource',
		resource: {
			uri: vscode.Uri.file(ref.path).toString(),
			mimeType: 'text/plain',
			text: body,
		},
	};
}

/**
 * Translates a {@link NormalizedTurnInput} into ACP v1 {@link ContentBlock} items.
 * Emits the user's prompt as a `text` block followed by structured `resource` /
 * `resource_link` blocks for attached files, line ranges/bookmarks, folders, and images (URI/path only).
 */
export async function translateToAcpContentBlocks(
	input: NormalizedTurnInput
): Promise<ContentBlock[]> {
	const blocks: ContentBlock[] = [{ type: 'text', text: input.text }];
	const contextItems = input.attachedContext ?? [];

	for (const item of contextItems) {
		if (item.kind === 'file') {
			blocks.push(await buildAcpFileBlock(item));
		} else if (item.kind === 'lines') {
			blocks.push(buildAcpLinesBlock(item));
		} else if (item.kind === 'folder') {
			blocks.push(await buildAcpFolderBlock(item));
		}
	}

	for (const img of extractLocalImageReferences(contextItems)) {
		blocks.push({
			type: 'resource_link',
			uri: img.uri,
			name: img.displayName,
			title: img.relativePath,
			mimeType: img.mimeType,
		});
	}

	return blocks;
}

/**
 * Translates a {@link NormalizedTurnInput} into a deterministic, cache-friendly
 * `<attached_context>` XML envelope prepended to the user's prompt text for
 * harnesses that do not support native ACP `resource` blocks.
 */
export async function translateToXmlEnvelope(input: NormalizedTurnInput): Promise<string> {
	const contextItems = input.attachedContext ?? [];
	if (contextItems.length === 0) {
		return input.text;
	}

	const rawParts: string[] = [];
	const entriesToRender: Array<
		| { kind: 'folder'; path: string; absolutePath: string; fileCount: number; listing: string }
		| {
				kind: 'file';
				path: string;
				absolutePath: string;
				langAttr: string;
				linesAttr: string;
				sourceAttr: string;
				dirtyAttr: string;
				inlineText?: string;
		  }
		| {
				kind: 'lines';
				path: string;
				absolutePath: string;
				lineRange: string;
				langAttr: string;
				noteAttr: string;
				body: string;
		  }
		| { kind: 'image'; img: LocalImageReference }
	> = [];

	for (const item of contextItems) {
		if (item.kind === 'folder') {
			const absolutePath = path.resolve(item.path);
			const entries = await collectBoundedFolderListing(absolutePath);
			const listing = entries.join(', ');
			rawParts.push(listing);
			entriesToRender.push({
				kind: 'folder',
				path: item.relativePath || absolutePath,
				absolutePath,
				fileCount: item.fileCount,
				listing,
			});
		} else if (item.kind === 'file') {
			const absolutePath = path.resolve(item.path);
			const openDoc = findOpenDocument(absolutePath);
			const langAttr = item.languageId ? ` language="${escapeXmlAttr(item.languageId)}"` : '';
			const linesAttr = item.lineCount >= 0 ? ` lines="${item.lineCount}"` : '';
			const sourceAttr = item.source === 'pasted' ? ' source="pasted"' : '';
			let inlineText: string | undefined;
			let dirtyAttr = '';
			if (item.source === 'pasted') {
				inlineText = await readBoundedPastedFileText(absolutePath);
				if (inlineText !== undefined) {
					rawParts.push(inlineText);
				}
			} else if (openDoc?.isDirty) {
				const text = openDoc.getText();
				if (Buffer.byteLength(text, 'utf8') <= MAX_INLINE_FILE_BYTES) {
					inlineText = text;
					dirtyAttr = ' dirty="true"';
					rawParts.push(text);
				}
			}
			entriesToRender.push({
				kind: 'file',
				path: item.relativePath || absolutePath,
				absolutePath,
				langAttr,
				linesAttr,
				sourceAttr,
				dirtyAttr,
				inlineText,
			});
		} else if (item.kind === 'lines') {
			const absolutePath = path.resolve(item.path);
			const langAttr = item.languageId ? ` language="${escapeXmlAttr(item.languageId)}"` : '';
			const noteAttr = item.note?.trim() ? ` note="${escapeXmlAttr(item.note.trim())}"` : '';
			const lineRange =
				item.startLine === item.endLine
					? `${item.startLine}`
					: `${item.startLine}-${item.endLine}`;
			const body = item.lines.join('\n');
			rawParts.push(body);
			entriesToRender.push({
				kind: 'lines',
				path: item.relativePath || absolutePath,
				absolutePath,
				lineRange,
				langAttr,
				noteAttr,
				body,
			});
		}
	}

	for (const img of extractLocalImageReferences(contextItems)) {
		entriesToRender.push({ kind: 'image', img });
	}

	if (entriesToRender.length === 0) {
		return input.text;
	}

	const nonce = generateCollisionSafeNonce(rawParts.join('\n'));
	const sections: string[] = [];
	for (const entry of entriesToRender) {
		if (entry.kind === 'folder') {
			sections.push(
				`  <folder_${nonce} path="${escapeXmlAttr(entry.path)}" absolutePath="${escapeXmlAttr(entry.absolutePath)}" files="${entry.fileCount}">\n    ${entry.listing}\n  </folder_${nonce}>`
			);
		} else if (entry.kind === 'file') {
			if (entry.inlineText !== undefined) {
				sections.push(
					`  <file_${nonce} path="${escapeXmlAttr(entry.path)}" absolutePath="${escapeXmlAttr(entry.absolutePath)}"${entry.linesAttr}${entry.langAttr}${entry.sourceAttr}${entry.dirtyAttr}>\n${entry.inlineText}\n  </file_${nonce}>`
				);
			} else {
				sections.push(
					`  <file_${nonce} path="${escapeXmlAttr(entry.path)}" absolutePath="${escapeXmlAttr(entry.absolutePath)}"${entry.linesAttr}${entry.langAttr}${entry.sourceAttr} />`
				);
			}
		} else if (entry.kind === 'lines') {
			sections.push(
				`  <selection_${nonce} path="${escapeXmlAttr(entry.path)}" absolutePath="${escapeXmlAttr(entry.absolutePath)}" lines="${entry.lineRange}"${entry.langAttr}${entry.noteAttr}>\n${entry.body}\n  </selection_${nonce}>`
			);
		} else {
			const { img } = entry;
			sections.push(
				`  <image_${nonce} path="${escapeXmlAttr(img.relativePath)}" absolutePath="${escapeXmlAttr(img.path)}" uri="${escapeXmlAttr(img.uri)}" name="${escapeXmlAttr(img.displayName)}" mimeType="${escapeXmlAttr(img.mimeType)}" bytes="${img.byteLength}" />`
			);
		}
	}

	return `<attached_context boundary="${escapeXmlAttr(nonce)}">\n${sections.join('\n')}\n</attached_context>\n\n${input.text}`;
}

/**
 * Formats the exact prompt payload dispatched to a harness for inspection, copy, and
 * `.txt` export — rendering native ACP `ContentBlock[]` JSON when `useAcpContentBlocks`
 * is enabled (and non-trivial) or the combined history-transfer + XML envelope otherwise.
 */
export async function formatPromptSentToHarness(
	input: NormalizedTurnInput,
	options?: { useAcpContentBlocks?: boolean }
): Promise<string> {
	if (options?.useAcpContentBlocks) {
		const currentBlocks = await translateToAcpContentBlocks(input);
		const promptBlocks: ContentBlock[] = input.historyTransfer
			? [{ type: 'text', text: input.historyTransfer.xmlEnvelope }, ...currentBlocks]
			: currentBlocks;
		if (promptBlocks.length === 1 && promptBlocks[0].type === 'text') {
			return promptBlocks[0].text;
		}
		return JSON.stringify(promptBlocks, null, 2);
	}

	const currentTurnXml = await translateToXmlEnvelope(input);
	return input.historyTransfer
		? `${input.historyTransfer.xmlEnvelope}\n\n${currentTurnXml}`
		: currentTurnXml;
}

/**
 * Returns directory paths for attached folders, external dropped files, and staged/promoted
 * images or pasted files that lie outside the current workspace root folders so adapters
 * can register them via `additionalDirectories` / `--add-dir`.
 */
export function extractAdditionalDirectories(
	context: readonly ContextReference[],
	workspaceRoots: readonly string[]
): string[] {
	const normalizedRoots = workspaceRoots.map((root) =>
		path.resolve(root).toLowerCase()
	);
	const extras = new Set<string>();

	const maybeAddDir = (candidateDir: string): void => {
		const resolved = path.resolve(candidateDir);
		const lower = resolved.toLowerCase();
		const insideWorkspace = normalizedRoots.some(
			(root) => lower === root || lower.startsWith(`${root}${path.sep}`)
		);
		if (!insideWorkspace) {
			extras.add(resolved);
		}
	};

	for (const item of context) {
		if (item.kind === 'folder' && item.path) {
			maybeAddDir(item.path);
		} else if (item.kind === 'file' && item.path) {
			maybeAddDir(path.dirname(path.resolve(item.path)));
		}
	}

	for (const img of extractLocalImageReferences(context)) {
		maybeAddDir(path.dirname(img.path));
	}

	return [...extras];
}
