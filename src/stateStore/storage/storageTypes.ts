import type * as vscode from 'vscode';
import type { ImageContextMimeType } from '../context/contextTypes';
import type { ChatMessage } from '../messageTypes';

/** Active workspace persistence mode resolved by {@link WorkspaceStorageService}. */
export type StorageMode = 'workspace' | 'ephemeral-window' | 'memory-only';

/** Provenance of a conversation title so auto-titling never overwrites explicit user renames. */
export type ConversationTitleSource = 'default' | 'auto' | 'manual';

/** Per-harness persisted session binding scoped to a workspace root fingerprint. */
export interface PersistedHarnessSession {
	harnessId: string;
	externalSessionId: string;
	/** True only after the harness has explicitly confirmed `externalSessionId` (e.g. via `system.init` / `session/new`). */
	sessionIdConfirmed: boolean;
	/** 16-hex SHA-256 of canonical sorted workspace roots at session creation time. */
	workspaceRootsHash: string;
	/** Working directory passed to the harness adapter when creating the session. */
	cwd: string;
	/** Last message ID known to be synchronized into this external CLI session. */
	syncedUpToMessageId?: string;
	/** Number of substantive messages synchronized into this external CLI session. */
	syncedMessageCount: number;
	/** 16-hex SHA-256 over canonical post-sanitization `(id, role, normalizeLf(text), status)` up to the watermark. */
	prefixHash?: string;
	lastModelId?: string;
	lastModeId?: string;
	lastEffortId?: string;
	boundAt: number;
	updatedAt: number;
}

/** Lightweight conversation metadata stored in disk-authoritative `conversations/index.json`. */
export interface ConversationThreadMetadataV2 {
	id: string;
	title: string;
	titleSource: ConversationTitleSource;
	titleUpdatedAt?: number;
	createdAt: number;
	updatedAt: number;
	/** Count of substantive (`'user' | 'assistant'`) messages only (excludes `'system'` dividers). */
	messageCount: number;
	lastMessagePreview?: string;
	pinned: boolean;
	archived: boolean;
	harnessId?: string;
	externalSessionId?: string;
	lastModelId?: string;
	lastModeId?: string;
	lastEffortId?: string;
	harnessSessions?: Record<string, PersistedHarnessSession>;
	distinctHarnessIds?: string[];
	distinctModelIds?: string[];
	tags?: string[];
	approxBytes?: number;
}

/** Disk-authoritative conversation index stored at `<storageRoot>/conversations/index.json`. */
export interface PersistedConversationIndexV2 {
	schemaVersion: 2;
	revision: number;
	updatedAt: number;
	activeConversationId?: string;
	threads: ConversationThreadMetadataV2[];
}

/** Disk-authoritative per-thread transcript stored at `<storageRoot>/conversations/<conversationId>.json`. */
export interface PersistedConversationTranscriptV2 {
	schemaVersion: 2;
	conversationId: string;
	workspaceRootsHash: string;
	createdAt: number;
	updatedAt: number;
	savedAt: number;
	lastContextWindow?: { used: number; size: number };
	messages: ChatMessage[];
}

/** Change categories emitted when conversation metadata, messages, or active selection mutates. */
export type ConversationChangeKind =
	| 'created'
	| 'metadataUpdated'
	| 'messagesUpdated'
	| 'renamed'
	| 'activeChanged'
	| 'deleted'
	| 'reloaded';

/** Event payload emitted on conversation store mutations. */
export interface ConversationChangeEvent {
	kind: ConversationChangeKind;
	conversationId?: string;
}

/** Workspace descriptor persisted at `<storageRoot>/workspace.json`. */
export interface PersistedWorkspaceDescriptor {
	schemaVersion: 1;
	storageMode: 'workspace' | 'ephemeral-window';
	workspaceName: string;
	/** Canonicalized folder URI strings (sorted). Empty array for empty-window mode. */
	workspaceRoots: string[];
	/** SHA-256 (16 hex chars) of canonical sorted roots; `'empty-window'` when no folders. */
	workspaceRootsHash: string;
	/** Remote authority if running on a remote host (e.g. `'wsl+Ubuntu'`, `'ssh-remote+box'`). */
	remoteName?: string;
	createdAt: number;
	lastActiveAt: number;
	/** Cached approximate byte size of `conversations/` + `attachments/` from last scan. */
	estimatedStorageBytes?: number;
}

/** Live snapshot of workspace storage mode, roots, trust, and optional quota warning. */
export interface WorkspaceStorageSnapshot {
	storageMode: StorageMode;
	storageRootUri?: vscode.Uri;
	attachmentsRootUri?: vscode.Uri;
	workspaceName: string;
	workspaceRoots: readonly string[];
	workspaceRootsHash: string;
	workspaceFolderCount: number;
	isTrusted: boolean;
	remoteName?: string;
	quotaWarning?: {
		usedBytes: number;
		limitBytes: number;
	};
}

/** Approximate disk consumption breakdown inside the active workspace storage root. */
export interface StorageUsageStats {
	conversationsBytes: number;
	attachmentsBytes: number;
	totalBytes: number;
	limitBytes: number;
	overSoftQuota: boolean;
}

/** Options controlling atomic file write retry budgets. */
export interface AtomicWriteOptions {
	/** When true (during extension deactivation), cap Windows rename retries to 2 quick attempts. */
	shutdownMode?: boolean;
}

/** Options controlling safe JSON reads and corruption quarantine behavior. */
export interface ReadJsonOptions {
	/** Move syntactically corrupt files into `.corrupt/` instead of leaving them unreadable. */
	quarantineOnCorrupt?: boolean;
}

/** Metadata returned after staging a validated raster image into `attachments/_staging/`. */
export interface StagedImageAttachment {
	sha256: string;
	fileUri: vscode.Uri;
	attachmentRelPath: string;
	byteLength: number;
	mimeType: ImageContextMimeType;
}

/** Supported extensions for auto-converted large pasted text attachments. */
export type TextAttachmentExt = 'txt' | 'json' | 'md';

/** Metadata returned after staging a large pasted text file into `attachments/_staging/`. */
export interface StagedTextAttachment {
	fileName: string;
	sha256: string;
	fileUri: vscode.Uri;
	attachmentRelPath: string;
	byteLength: number;
	lineCount: number;
	ext: TextAttachmentExt;
}
