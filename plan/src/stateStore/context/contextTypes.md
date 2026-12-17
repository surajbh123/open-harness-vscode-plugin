# `src/stateStore/context/contextTypes.ts`

## Purpose
Browser-safe unified context reference types and formatting helpers shared between the extension host and webview scripts.

## Exports
- Types: `ContextReferenceKind` (`'folder' | 'file' | 'lines' | 'image'`), `ImageContextMimeType` (`'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'`), `ContextTrigger` (`'@' | '@F:' | '@@'`), `ChatMessageRole`, `BaseContextReference`, `FolderContextReference`, `FileContextReference`, `LinesContextReference`, `ImageContextReference` (with `mimeType`, `byteLength`, `sha256`, `width?`, `height?`, `dataUrlPreview?`), `ContextReference`, `ContextSearchCandidate`, `ContextAttachmentCandidate`, `ContextNavigationTarget`, `InlineMentionSpan`.
- Helpers: `getFileBaseName`, `formatLineRange`, `normalizePathForKey`, `getContextDedupeKey` (deduplicates images by `image:${sha256}`), `extractSnippetPreview`, `formatMentionToken`.
