---
source: scripts/sync-plan-docs.mjs
runtime: build
layer: build
domain: core
tier: standard
status: active
stability: internal
summary: TypeScript AST script that syncs AUTO:REFS, AUTO:DEPS, frontmatter exports/depends_on/type_depends_on/used_by/doc_hash, validates doc integrity, and generates compact plan/INDEX.md.
keywords: [docs-sync, ast, typescript-compiler-api, doc-hash, index-generator, stale-check, integrity-validation]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports: []
depends_on: []
used_by_count: 0
used_by: []
doc_hash: 5b416c877366
---

# `scripts/sync-plan-docs.mjs`

## Purpose
Synchronizes machine-derived sections across mirrored `plan/` markdown docs using the TypeScript Compiler API across both `tsconfig.json` and `tsconfig.webview.json`, validates plan/source integrity on `--check`, reports source-hash drift during `--sync`, and generates a compact, sub-sectioned `plan/INDEX.md` for fast AI context discovery.
- **Out of scope:** Authoring semantic prose (`Purpose`, `Data Flow`, `Invariants & Gotchas`, `Design Decisions`, `Change Coupling`) and documenting test files (`src/test/**` is excluded).

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:** None.
- **External packages:** `node:crypto`, `node:fs`, `node:path`, `node:url`, `typescript`
<!-- AUTO:DEPS:END -->

- **CLI Flags:** No flags = write updates in place (`npm run docs:sync`) and report any `doc_hash` changes or integrity warnings; `--check` = fail with exit code `1` on stale docs, stale `plan/INDEX.md`, or any integrity violation (`npm run docs:check`).
- **Filesystem I/O:** Resolves repository root from `import.meta.url`; reads `tsconfig.json`, `tsconfig.webview.json`, `src/**`, `plan/README.md`, and `plan/**/*.md` (excluding `plan/ideas/**`, `plan/README.md`, `plan/AGENTS.md`, `plan/INDEX.md`); writes updated `plan/**/*.md` and `plan/INDEX.md`.

## Design Decisions (Why)
- **Dual-program semantic analysis:** Loading both `tsconfig.json` and `tsconfig.webview.json` gives true `TypeChecker` symbol resolution across extension-host, shared, and webview client boundaries without extra dependencies beyond `typescript`, and `analyzeJsFile()` also parses `.js`/`.mjs` files with `ts.createSourceFile` instead of fragile regexes.
- **Runtime vs. type-only dependency separation:** Uses both explicit `import type`/`export type` syntax and `TypeChecker` symbol value flags (`(sym.flags & ts.SymbolFlags.Value) === 0`) to split runtime `depends_on` from `type_depends_on` and separate `AUTO:DEPS` groups, preventing false cross-runtime leak signals.
- **Interface & external `implements` attribution:** Pass 2 records `ts.MethodSignature` and `ts.PropertySignature` references alongside class member references, and attributes class members via `heritageClauses` (`*via IHarnessAdapter*: ...` or `*implements vscode.Disposable*`) instead of falsely marking them `_internal / unused_`.
- **Barrel-consistent `used_by` + `used_by_count`:** Merges direct importers with `symbolRefs` barrel-resolved consumers so frontmatter `used_by` agrees with `AUTO:REFS`, while `used_by_count` preserves true fan-in when `used_by` is capped at 10 entries.
- **Name-preserving signature compaction:** `formatCallableSignature()` drops verbose types while preserving parameter names before falling back to `(N params)`, keeping argument semantics readable without opening source files.
- **Compact sub-sectioned `plan/INDEX.md`:** Merges `Plan Doc` and `Source` into a single linked source path, combines compact runtime codes with `layer`, deduplicates keywords against row text, splits large `side-panel` docs into 5 path-derived sub-sections, and adds a top Sections quick-jump table so the full index fits comfortably within a single file read.
- **Quote- and hash-safe frontmatter parser:** `parseFrontmatter()` preserves `#` characters inside quoted strings and `summary` values (e.g. `#message-list`), supports YAML block scalars (`|`, `>`), and parses quoted inline arrays.
- **LF-normalized `doc_hash` + drift nudge:** Normalizes CRLF to LF before hashing and prints docs whose `doc_hash` changed during `docs:sync` so human/AI prose can be verified.

## Invariants & Gotchas
- **Ownership boundary:** Only edits the bottom auto-managed frontmatter keys (`exports`, `depends_on`, `type_depends_on`, `used_by_count`, `used_by`, `doc_hash`) and content strictly inside `<!-- AUTO:REFS:START/END -->` and `<!-- AUTO:DEPS:START/END -->`; never touches human/AI prose outside those fences.
- **Strict `--check` integrity gates:** Fails on missing plan docs for non-test `src/**/*.ts`, missing `source` or `companion_sources` files on disk, missing `AUTO:REFS`/`AUTO:DEPS` markers, invalid frontmatter enum values (`runtime`, `tier`, `status`), broken backticked `src/...` paths in human prose, and broken relative links or `INDEX.md` anchors in `plan/README.md`.
- **Companion hashes:** When `companion_sources` is specified in frontmatter (e.g., `styles.css`), `doc_hash` covers `source` plus every companion file in order.
- **Zero-dependency ESM:** Runs directly via Node (`node scripts/sync-plan-docs.mjs`) without a TypeScript build step.

## Change Coupling
- **Manifest (`package.json`):** Wired to `npm run docs:sync` and `npm run docs:check`.
- **TS configs:** Reads `tsconfig.json` and `tsconfig.webview.json`; renaming either requires updating `analyzeTypeScriptCodebase()`.
- **Plan docs & `plan/README.md`:** Changing auto-managed frontmatter keys, `INDEX.md` section IDs, or marker names requires syncing `plan/**/*.md`, `plan/README.md` anchors, `AGENTS.md`, and `plan/AGENTS.md`.
