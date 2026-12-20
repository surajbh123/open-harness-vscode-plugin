---
source: src/harness/promptContextTranslator.ts
runtime: extension-host
layer: service
domain: harness
tier: standard
status: active
stability: public-api
summary: Translates NormalizedTurnInput and attached workspace context into native ACP v1 ContentBlock arrays or deterministic XML envelopes, plus external directory extraction.
keywords: [prompt-translator, acp-content-blocks, xml-envelope, dirty-buffers, context-reference, additional-directories]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - LocalImageReference
  - extractLocalImageReferences
  - translateToAcpContentBlocks
  - translateToXmlEnvelope
  - formatPromptSentToHarness
  - extractAdditionalDirectories
depends_on:
  - src/harness/conversationHistoryTransfer.ts
type_depends_on:
  - src/harness/harnessTypes.ts
  - src/stateStore/context/index.ts
used_by_count: 10
used_by:
  - src/harness/adapters/acpHarnessAdapter.ts
  - src/harness/adapters/agyStreamJsonAdapter.ts
  - src/harness/adapters/claudeStreamJsonAdapter.ts
  - src/harness/adapters/codexAppServerAdapter.ts
  - src/harness/adapters/cursorStreamJsonAdapter.ts
  - src/harness/adapters/gooseStreamJsonAdapter.ts
  - src/harness/adapters/vscodeLmAdapter.ts
  - src/harness/harnessSessionManager.ts
  - src/harness/index.ts
  - src/ui/sidePanel/harnessMessageHandler.ts
doc_hash: 259aaa293322
---

# `src/harness/promptContextTranslator.ts`

## Purpose
Translates Zolari's `NormalizedTurnInput` (prompt text plus `file`, `folder`, `lines`, and `image` `ContextReference` items) into either native ACP v1 `ContentBlock[]` items or a deterministic `<attached_context>` XML envelope fallback, exports the vendor-neutral `LocalImageReference` / `extractLocalImageReferences()` path/URI primitive (zero base64), and detects external directories for attached folders, files, and images outside workspace roots for adapter directory whitelisting.
- **Out of scope:** Context collection/search (`src/ui/sidePanel/context/*`), store persistence (`src/stateStore/context/*`), cross-harness conversation handoffs (`src/harness/crossHarnessHandoff.ts`), and wire transmission (`src/harness/adapters/*`).

## Data Flow
`NormalizedTurnInput` + `vscode.workspace.textDocuments` + `fs.readdir`
  - ACP path: `translateToAcpContentBlocks()` --> `[text, ...resource | resource_link]` (`@agentclientprotocol/sdk` `ContentBlock[]`)
  - Fallback path: `translateToXmlEnvelope()` --> `"<attached_context>...</attached_context>\n\n<prompt>"`
  - Multi-root path: `extractAdditionalDirectories(context, workspaceRoots)` --> `string[]` (deduplicated external folder paths)

## Public Contract & References
### Behaviour & Side Effects
- `extractLocalImageReferences(context)`: Extracts all attached `image` references with a non-empty local disk path (and not marked `missing`) into vendor-neutral `LocalImageReference` records (`path`, `relativePath`, `uri`, `displayName`, `mimeType`, `byteLength`) without base64 payloads.
- `translateToAcpContentBlocks(input)`: Emits `{ type: 'text', text: input.text }` first, followed by one ACP `ContentBlock` per `attachedContext` item:
  - `file`: For auto-staged large pasted text files (`source === 'pasted'`), embeds a `{ type: 'resource' }` block if UTF-8 size `<= 64 KB` (`MAX_INLINE_PASTED_BYTES`, preferring live open editor buffers). For other files, embeds a `{ type: 'resource' }` block when open with unsaved edits (`doc.isDirty`) and UTF-8 byte length `<= 32 KB` (`MAX_INLINE_FILE_BYTES`). Otherwise emits a lightweight `{ type: 'resource_link' }` block with `file://` absolute URI, `name: displayName`, `title: relativePath`, and inferred MIME type.
  - `lines`: Always embeds a `{ type: 'resource' }` block with `#L<start>` or `#L<start>-L<end>` URI fragment, header comment (including optional bookmark `note`), and exact line contents.
  - `folder`: Walks the directory (up to depth 3, max 100 entries, skipping ignored build/VCS folders) and emits a `{ type: 'resource', mimeType: 'text/plain' }` block containing the bounded listing.
  - `image`: Emits a lightweight `{ type: 'resource_link' }` block via `extractLocalImageReferences()` carrying the `file://` URI, `name`, `title: relativePath`, and `mimeType` (zero base64 — underlying harness decides how to read it).
- `translateToXmlEnvelope(input)`: Returns `input.text` unchanged when `attachedContext` is empty (or yields no renderable entries); otherwise prepends a deterministic `<attached_context>` wrapper containing `<folder>`, `<file>` (inlining pasted files `<= 64 KB` with `source="pasted"` or dirty open buffers `<= 32 KB` with `dirty="true"`), `<selection>`, and `<image>` elements, emitting **both** `path` (workspace-relative) and `absolutePath` (canonical absolute path on disk) on every entry (plus `uri` on `<image>`).
- `formatPromptSentToHarness(input, options?)`: Formats the exact prompt payload dispatched to a harness for inspection, copy, and `.txt` export — returning pretty-printed ACP `ContentBlock[]` JSON when `useAcpContentBlocks` is enabled and non-trivial (or plain text for single-text blocks), or the combined `historyTransfer.xmlEnvelope` + `translateToXmlEnvelope()` string otherwise.
- `extractAdditionalDirectories(context, workspaceRoots)`: Pure helper returning deduplicated `path.resolve`-normalized directory paths for `folder` references and parent directories of `file` and `image` references (such as external dropped files or promoted attachments) that lie outside all provided `workspaceRoots`.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `LocalImageReference` | interface | _local / re-exported_ |
| `extractLocalImageReferences` | `(context: readonly ContextReference[] \| undefined) -> LocalImageReference[]` | `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.sendTurn()`) |
| `translateToAcpContentBlocks` | `(input: NormalizedTurnInput) -> Promise<ContentBlock[]>` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.sendTurn()`) |
| `translateToXmlEnvelope` | `(input: NormalizedTurnInput) -> Promise<string>` | `src/harness/adapters/acpHarnessAdapter.ts` (`AcpHarnessAdapter.sendTurn()`); `src/harness/adapters/agyStreamJsonAdapter.ts` (`AgyStreamJsonAdapter.sendTurn()`); `src/harness/adapters/claudeStreamJsonAdapter.ts` (`ClaudeStreamJsonAdapter.sendTurn()`); `src/harness/adapters/codexAppServerAdapter.ts` (`CodexAppServerAdapter.sendTurn()`); `src/harness/adapters/cursorStreamJsonAdapter.ts` (`CursorStreamJsonAdapter.sendTurn()`); `src/harness/adapters/gooseStreamJsonAdapter.ts` (`GooseStreamJsonAdapter.sendTurn()`); *(+2 more files)* |
| `formatPromptSentToHarness` | `(input: NormalizedTurnInput, options?: { useAcpContentBlocks?: boolean }) -> Promise<string>` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`) |
| `extractAdditionalDirectories` | `(context: readonly ContextReference[], workspaceRoots: readonly string[]) -> string[]` | `src/harness/harnessSessionManager.ts` (`HarnessSessionManager.sendPrompt()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/harness/conversationHistoryTransfer.ts` — `generateCollisionSafeNonce`
- **Internal type-only dependencies:**
  - `src/harness/harnessTypes.ts` — `NormalizedTurnInput`
  - `src/stateStore/context/index.ts` — `ContextReference`, `FileContextReference`, `FolderContextReference`, `ImageContextMimeType`, `LinesContextReference`
- **External packages:** `fs/promises`, `path`, `vscode`
- **External type-only packages:** `@agentclientprotocol/sdk`
<!-- AUTO:DEPS:END -->

- **VS Code APIs & Contributions:** `vscode.workspace.textDocuments` (to detect unsaved dirty buffers), `vscode.Uri.file()` (to build `file://` URIs for ACP blocks).
- **Subprocesses & External I/O:** Performs bounded read-only filesystem traversal via `fs/promises.readdir` when translating `folder` context items.
- **State & Storage:** Stateless; reads live editor buffers and filesystem without mutating any store.

## Error Handling
- **Throws:** Does not throw on unreadable directories during folder walking (`fs.readdir` errors are caught and skipped so partial listings still succeed).
- **Surfaces to user:** None; returns translated payloads to calling adapters.

## Performance & Async Behaviour
- **Bounded inline size:** Dirty file embedding is capped at `MAX_INLINE_FILE_BYTES = 32 * 1024` (32 KB) to prevent blowing up prompt token budgets or JSON-RPC frames; larger dirty files fall back to `resource_link` / self-closing `<file />`.
- **Bounded directory traversal:** `collectBoundedFolderListing` caps recursion at `MAX_FOLDER_DEPTH = 3` and `MAX_FOLDER_ENTRIES = 100`, sorts entries deterministically via `localeCompare`, and skips `.git`, `node_modules`, `dist`, `out`, `.next`, `.nuxt`, `build`, `target`, `__pycache__`, and `.venv`.

## Design Decisions (Why)
- **Inline only dirty open buffers for `file` references:** Saved files can be read on demand by agent CLIs via filesystem tools or ACP `fs/read_text_file`, keeping prompts lean, while dirty unsaved edits exist only in VS Code memory and must be embedded so the agent sees live changes.
- **Deterministic XML formatting & sorted directory listings:** Preserves prompt prefix caching across turns by emitting stable tag ordering and alphabetically sorted folder trees.
- **Type-only `@agentclientprotocol/sdk` import:** Uses `import type { ContentBlock } from '@agentclientprotocol/sdk' with { 'resolution-mode': 'import' }` so the SDK's types validate ACP block shapes with zero runtime bundle weight.

## Invariants & Gotchas
- **XML attribute escaping vs. element body:** `escapeXmlAttr` escapes `&`, `"`, `<`, and `>` in XML attribute values (`path`, `language`, `note`), while `<file>` and `<selection>` element bodies intentionally embed raw source code verbatim so code syntax is not corrupted.
- **Case-insensitive path comparison:** `findOpenDocument` and `extractAdditionalDirectories` lowercase `path.resolve(...)` results for Windows compatibility; on case-sensitive POSIX filesystems this assumes no two distinct open files differ solely by case.
- **Workspace prefix boundary check:** `extractAdditionalDirectories` checks `lower === root || lower.startsWith(\`${root}${path.sep}\`)` to avoid false positives on sibling directories sharing a name prefix (e.g., `/repo` vs `/repo-2`).

## Change Coupling
- **Code siblings:** Consumed by `src/harness/harnessSessionManager.ts` (`extractAdditionalDirectories`) and adapters under `src/harness/adapters/` (`translateToAcpContentBlocks` in `acpHarnessAdapter.ts`, `translateToXmlEnvelope` in non-ACP adapters).
- **Context model:** Tightly coupled to `ContextReference` discriminated union (`file`, `folder`, `lines`) in `src/stateStore/context/`.
