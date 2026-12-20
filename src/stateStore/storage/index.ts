/**
 * Public barrel export for Zolari's workspace-scoped storage foundation.
 */

export {
	computeDirectorySizeBytes,
	deleteDirectoryIfExists,
	deleteFileIfExists,
	ensurePrivateDirectory,
	quarantineCorruptFile,
	readJsonSafe,
	withAdvisoryFileLock,
	writeFileAtomic,
	type AdvisoryLockOptions,
	type ReadJsonSafeOptions,
} from './atomicFs';
export { PathLockManager } from './pathLockManager';
export {
	assertPathInsideRoot,
	assertUriInsideRoot,
	computeWorkspaceRootsHash,
	detectRasterImageMime,
	isSensitivePath,
	isValidConversationId,
	normalizeWorkspaceRootForHash,
	validateAttachmentFilename,
	validateConversationId,
	type UriLike,
} from './pathSecurity';
export type {
	AtomicWriteOptions,
	ConversationChangeEvent,
	ConversationChangeKind,
	ConversationThreadMetadataV2,
	ConversationTitleSource,
	PersistedConversationIndexV2,
	PersistedConversationTranscriptV2,
	PersistedHarnessSession,
	PersistedWorkspaceDescriptor,
	ReadJsonOptions,
	StagedImageAttachment,
	StagedTextAttachment,
	StorageMode,
	StorageUsageStats,
	TextAttachmentExt,
	WorkspaceStorageSnapshot,
} from './storageTypes';
export { WorkspaceStorageService } from './workspaceStorageService';
