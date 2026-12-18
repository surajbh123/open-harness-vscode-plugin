---
source: scripts/sync-plan-docs.mjs
runtime: build
layer: build
domain: core
tier: standard
status: active
stability: internal
summary: TypeScript AST script that syncs AUTO:REFS, AUTO:DEPS, frontmatter exports/depends_on/used_by/doc_hash, and generates plan/INDEX.md.
keywords: [docs-sync, ast, typescript-compiler-api, doc-hash, index-generator, stale-check]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports: []
depends_on: []
used_by: []
doc_hash: 8841cdf442fe
---

# `scripts/sync-plan-docs.mjs`

## Purpose
Synchronizes machine-derived sections across migrated `plan/` markdown docs using the TypeScript Compiler API across both `tsconfig.json` and `tsconfig.webview.json`, detects stale docs via `--check`, and generates `plan/INDEX.md` for fast AI context discovery.
- **Out of scope:** Authoring semantic prose (`Purpose`, `Data Flow`, `Invariants & Gotchas`, `Design Decisions`, `Change Coupling`) and documenting test files (`src/test/**` is excluded).

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal dependencies:** None.
- **External packages:** `node:crypto`, `node:fs`, `node:path`, `typescript`
<!-- AUTO:DEPS:END -->

- **CLI Flags:** No flags = write updates in place (`npm run docs:sync`); `--check` = verify no migrated doc or `plan/INDEX.md` is stale and exit `1` on drift (`npm run docs:check`).
- **Filesystem I/O:** Reads `tsconfig.json`, `tsconfig.webview.json`, `src/**`, `plan/**/*.md` (excluding `plan/ideas/**`, `plan/README.md`, `plan/AGENTS.md`, `plan/INDEX.md`); writes updated `plan/**/*.md` and `plan/INDEX.md`.

## Design Decisions (Why)
- **Dual-program semantic analysis:** Loading both `tsconfig.json` and `tsconfig.webview.json` gives true `TypeChecker` symbol resolution across extension-host, shared, and webview client boundaries without adding third-party dependencies beyond already-installed `typescript`.
- **Compact `AUTO:REFS` table:** Renders exported symbols, signatures/kinds, and file-grouped callers in a single GFM table (`| Symbol | Signature / Kind | Callers / Usage |`) with capped file/caller counts and pipe-escaped cells, avoiding multi-line boilerplate and duplicate JSDoc prose while keeping exact call-site traceability.
- **Safe phase-wise migration:** Legacy plan files lacking YAML frontmatter with a `source:` key are skipped untouched so migration can proceed in batches without breaking `docs:check`.
- **LF-normalized `doc_hash`:** Normalizing CRLF to LF before hashing prevents spurious staleness between Windows and Unix line endings.

## Invariants & Gotchas
- **Ownership boundary:** Only edits the bottom auto-managed frontmatter keys (`exports`, `depends_on`, `used_by`, `doc_hash`) and content strictly inside `<!-- AUTO:REFS:START/END -->` and `<!-- AUTO:DEPS:START/END -->`; never touches human/AI prose outside those fences.
- **Companion hashes:** When `companion_sources` is specified in frontmatter (e.g., `styles.css`), `doc_hash` covers `source` plus every companion file in order.
- **Zero-dependency ESM:** Runs directly via Node (`node scripts/sync-plan-docs.mjs`) without a TypeScript build step.

## Change Coupling
- **Manifest (`package.json`):** Wired to `npm run docs:sync` and `npm run docs:check`.
- **TS configs:** Reads `tsconfig.json` and `tsconfig.webview.json`; renaming either requires updating `analyzeTypeScriptCodebase()`.
- **Plan docs:** Any change to marker names or frontmatter keys requires matching updates across migrated `plan/**/*.md` files and `plan/INDEX.md`.
