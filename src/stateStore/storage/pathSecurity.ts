import * as crypto from 'crypto';
import * as path from 'path';
import type { ImageContextMimeType } from '../context/contextTypes';

/** Structural subset of `vscode.Uri` so path security helpers remain pure-Node testable. */
export interface UriLike {
	readonly scheme: string;
	readonly fsPath: string;
	readonly path: string;
	toString(): string;
}

/** Strict allowlist for conversation identifiers (1–64 alphanumeric/hyphen/underscore chars). */
const CONVERSATION_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

/** Windows DOS device names that are invalid file or folder stems regardless of extension. */
const WINDOWS_RESERVED_STEM_PATTERN = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * Strict allowlist for attachment filenames stored under `attachments/`:
 * - Content-addressed raster images: `<16hex>.<png|jpg|webp|gif>`
 * - Auto-converted large pasted text files: `paste-<8hex>.<txt|json|md>`
 */
const ATTACHMENT_FILENAME_PATTERN =
	/^(?:[0-9a-f]{16}\.(?:png|jpg|webp|gif)|paste-[0-9a-f]{8}\.(?:txt|json|md))$/;

/** Path segments blocked from agent `fs/read_text_file` callbacks for host credential protection. */
const SENSITIVE_PATH_SEGMENTS = new Set(['.ssh', '.aws', '.gnupg']);

/** Returns true when `id` is a safe conversation identifier free of traversal and Windows reserved stems. */
export function isValidConversationId(id: string): boolean {
	return CONVERSATION_ID_PATTERN.test(id) && !WINDOWS_RESERVED_STEM_PATTERN.test(id);
}

/** Validates a conversation identifier and throws if it violates allowlist or Windows reserved-stem rules. */
export function validateConversationId(id: string): string {
	if (!isValidConversationId(id)) {
		throw new Error(`Invalid conversation ID: "${id}".`);
	}
	return id;
}

/** Validates a content-addressed attachment filename (`<16hex>.<ext>`) and throws on invalid input. */
export function validateAttachmentFilename(filename: string): string {
	if (!ATTACHMENT_FILENAME_PATTERN.test(filename)) {
		throw new Error(`Invalid attachment filename: "${filename}".`);
	}
	return filename;
}

/** Normalizes a filesystem path for prefix comparison (lowercasing on Windows for case-insensitivity). */
function normalizeFsPathForComparison(fsPath: string): string {
	const resolved = path.resolve(fsPath);
	return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * Verifies that `targetFsPath` resolves inside (or equal to) `rootFsPath`, throwing on path
 * traversal (`..`) or cross-drive escapes. Returns the resolved target path.
 */
export function assertPathInsideRoot(rootFsPath: string, targetFsPath: string): string {
	const resolvedRoot = path.resolve(rootFsPath);
	const resolvedTarget = path.resolve(targetFsPath);
	const rel = path.relative(
		normalizeFsPathForComparison(resolvedRoot),
		normalizeFsPathForComparison(resolvedTarget)
	);
	if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
		throw new Error(
			`Path traversal blocked: "${resolvedTarget}" escapes root "${resolvedRoot}".`
		);
	}
	return resolvedTarget;
}

/**
 * Verifies that `targetUri` uses the same URI scheme as `rootUri` and remains strictly contained
 * inside `rootUri`. Works for both `file:` URIs and virtual workspace URI schemes.
 */
export function assertUriInsideRoot(rootUri: UriLike, targetUri: UriLike): void {
	if (rootUri.scheme !== targetUri.scheme) {
		throw new Error(
			`URI scheme mismatch: "${targetUri.scheme}" does not match root scheme "${rootUri.scheme}".`
		);
	}
	if (rootUri.scheme === 'file') {
		assertPathInsideRoot(rootUri.fsPath, targetUri.fsPath);
		return;
	}
	const rootPosix = path.posix.normalize(rootUri.path).replace(/\/+$/, '');
	const targetPosix = path.posix.normalize(targetUri.path).replace(/\/+$/, '');
	const rel = path.posix.relative(rootPosix, targetPosix);
	if (rel === '..' || rel.startsWith('../') || path.posix.isAbsolute(rel)) {
		throw new Error(
			`URI traversal blocked: "${targetUri.toString()}" escapes root "${rootUri.toString()}".`
		);
	}
}

/** Canonicalizes a workspace folder URI into a deterministic string for workspace-root hashing. */
export function normalizeWorkspaceRootForHash(uri: UriLike): string {
	if (uri.scheme !== 'file') {
		return uri.toString().replace(/\/+$/, '');
	}
	const posix = path.resolve(uri.fsPath).replace(/\\/g, '/').replace(/\/+$/, '');
	return /^[A-Z]:\//.test(posix) ? `${posix[0].toLowerCase()}${posix.slice(1)}` : posix;
}

/** Computes a 16-hex SHA-256 fingerprint over sorted canonical workspace roots, or `'empty-window'` when empty. */
export function computeWorkspaceRootsHash(canonicalRoots: readonly string[]): string {
	if (canonicalRoots.length === 0) {
		return 'empty-window';
	}
	const sorted = [...canonicalRoots].sort();
	return crypto.createHash('sha256').update(sorted.join('\n')).digest('hex').slice(0, 16);
}

/**
 * Inspects leading magic bytes of a binary buffer and returns the verified raster image MIME type
 * (`image/png`, `image/jpeg`, `image/gif`, or `image/webp`), or `undefined` if unrecognized.
 */
export function detectRasterImageMime(buffer: Uint8Array): ImageContextMimeType | undefined {
	if (buffer.length < 4) {
		return undefined;
	}
	// PNG: 89 50 4E 47 0D 0A 1A 0A
	if (
		buffer.length >= 8 &&
		buffer[0] === 0x89 &&
		buffer[1] === 0x50 &&
		buffer[2] === 0x4e &&
		buffer[3] === 0x47 &&
		buffer[4] === 0x0d &&
		buffer[5] === 0x0a &&
		buffer[6] === 0x1a &&
		buffer[7] === 0x0a
	) {
		return 'image/png';
	}
	// JPEG: FF D8 FF
	if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
		return 'image/jpeg';
	}
	// GIF87a / GIF89a: 47 49 46 38 (37|39) 61
	if (
		buffer.length >= 6 &&
		buffer[0] === 0x47 &&
		buffer[1] === 0x49 &&
		buffer[2] === 0x46 &&
		buffer[3] === 0x38 &&
		(buffer[4] === 0x37 || buffer[4] === 0x39) &&
		buffer[5] === 0x61
	) {
		return 'image/gif';
	}
	// WebP: RIFF....WEBP
	if (
		buffer.length >= 12 &&
		buffer[0] === 0x52 &&
		buffer[1] === 0x49 &&
		buffer[2] === 0x46 &&
		buffer[3] === 0x46 &&
		buffer[8] === 0x57 &&
		buffer[9] === 0x45 &&
		buffer[10] === 0x42 &&
		buffer[11] === 0x50
	) {
		return 'image/webp';
	}
	return undefined;
}

/** Returns true when `fsPath` traverses sensitive host credential directories (`.ssh`, `.aws`, `.gnupg`). */
export function isSensitivePath(fsPath: string): boolean {
	const segments = path.resolve(fsPath).split(/[/\\]+/);
	return segments.some((segment) => SENSITIVE_PATH_SEGMENTS.has(segment.toLowerCase()));
}
