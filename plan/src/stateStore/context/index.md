# `src/stateStore/context/index.ts`

## Purpose
Barrel entry point re-exporting unified context reference types, helper functions, and `ContextStore`.

## Exports
- From `./contextTypes`: `BaseContextReference`, `ChatMessageRole`, `ContextAttachmentCandidate`, `ContextNavigationTarget`, `ContextReference`, `ContextReferenceKind`, `ContextSearchCandidate`, `ContextTrigger`, `FileContextReference`, `FolderContextReference`, `InlineMentionSpan`, `LinesContextReference`, `extractSnippetPreview`, `formatLineRange`, `formatMentionToken`, `getContextDedupeKey`, `getFileBaseName`, `normalizePathForKey`.
- From `./contextStore`: `ContextStore`, `NewContextReference`.
