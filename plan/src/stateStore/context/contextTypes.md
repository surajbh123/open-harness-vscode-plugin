# `src/stateStore/context/contextTypes.ts`

## Purpose
Browser-safe unified context reference types and formatting/deduplication helpers shared between the extension host and webview scripts (zero `vscode` or Node-only imports).

## Exported Types
- `ContextReferenceKind = 'folder' | 'file' | 'lines'`
- `ContextTrigger = '@' | '@F:' | '@@'`
- `ChatMessageRole = 'user' | 'assistant'`
- `BaseContextReference`: `{ id, kind, path, relativePath, displayName }`
- `FolderContextReference`: extends `BaseContextReference` with `kind: 'folder'` and `fileCount: number`
- `FileContextReference`: extends `BaseContextReference` with `kind: 'file'`, `lineCount: number` (`-1` for binary/unreadable), and optional `languageId`
- `LinesContextReference`: extends `BaseContextReference` with `kind: 'lines'`, `startLine`, `endLine`, `lineCount`, `lines`, `snippetPreview`, optional `languageId`, and optional `note`
- `ContextReference = FolderContextReference | FileContextReference | LinesContextReference`
- `ContextSearchCandidate`, `ContextAttachmentCandidate`, `ContextNavigationTarget`, `InlineMentionSpan`

## Exported Helpers
- `getFileBaseName(filePath)` — extracts the final path segment.
- `formatLineRange(startLine, endLine)` — formats `L46` or `L46-50`.
- `normalizePathForKey(filePath)` — normalizes slashes and Windows drive casing for canonical deduplication.
- `getContextDedupeKey(item)` — returns `folder:<path>`, `file:<path>`, or `lines:<path>:<start>-<end>`.
- `extractSnippetPreview(lines, note?, maxLength = 28)` — prefers `note` when non-empty, otherwise the first trimmed non-empty line, truncated with `…`.
- `formatMentionToken(item)` — formats `@<relativePath>` for folders, `@<displayName>:L<start>-<end>` for lines, or `@<displayName>` for files.
