# `src/harness/promptContextTranslator.ts`

## Purpose
Translates Zolari's `NormalizedTurnInput` (prompt text + unified `ContextReference[]` items: `file`, `folder`, `lines`) into either native ACP v1 `ContentBlock[]` items or a deterministic `<attached_context>` XML envelope fallback.

## Exports
- `translateToAcpContentBlocks(input: NormalizedTurnInput): Promise<ContentBlock[]>` (uses `import type { ContentBlock } from '@agentclientprotocol/sdk'`):
  - Emits `{ type: 'text', text: input.text }` first.
  - `FileContextReference`: emits an embedded `resource` block when an open VS Code editor buffer has unsaved dirty edits (≤ 32 KB), otherwise emits a lightweight `resource_link` block with `file://` URI and inferred MIME type.
  - `LinesContextReference`: always emits an embedded `resource` block with `#L<start>-L<end>` fragment, optional bookmark `note` header, and exact line text.
  - `FolderContextReference`: collects a bounded directory listing (depth ≤ 3, max 100 entries, skipping `.git`/`node_modules`/`dist`/`out`/etc.) and emits an embedded `resource` block.
- `translateToXmlEnvelope(input: NormalizedTurnInput): Promise<string>`:
  - Prepends a deterministic `<attached_context>` block containing `<folder>`, `<file>` (inlining dirty buffers ≤ 32 KB), and `<selection>` (with `lines` and optional `note`) elements before the user's prompt text.
- `extractAdditionalDirectories(context: readonly ContextReference[], workspaceRoots: readonly string[]): string[]`:
  - Identifies attached `folder` references located outside the active workspace root folders so adapters can register them via `additionalDirectories` / `--add-dir`.
