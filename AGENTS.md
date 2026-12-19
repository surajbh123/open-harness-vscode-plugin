# AI Agent Guidelines (Root)

> [!IMPORTANT]
> **🚨 TOP PRIORITY — PLAN ↔ CODE SYNC IS NON-NEGOTIABLE 🚨**
> Every code change **MUST** be followed by updating `plan/` so it matches the code.
> A task is **NOT complete** until the plan and code are in sync — no exceptions, even for "small" fixes.

These rules apply to **every** AI agent / assistant making changes in this repository.
Read [plan/AGENTS.md](./plan/AGENTS.md) too — it covers the `plan/` folder conventions (mirroring, `ideas/`, no test files) and the TypeScript JSDoc rules. They are not repeated here.

## Exemptions
- **`plan/ideas/`** — Files and folders inside [plan/ideas/](./plan/ideas) do **not** follow any repository rules (no plan ↔ code sync, no `plan/README.md` updates, no logger/lint/typecheck/JSDoc requirements). Treat it as a free scratchpad for prototypes, experiments, and rough ideas.

## Project
- VS Code extension **Zolari** (`ai-plugin`), written in TypeScript and bundled with `esbuild`.

## 🧭 Plan-First Context Discovery (ALWAYS)
Whenever the user asks a question, asks to check or investigate something, or gives any requirement:

1. **Check `plan/` first** — start with [plan/INDEX.md](./plan/INDEX.md) (and [plan/README.md](./plan/README.md) when helpful) to locate relevant modules by domain, layer, summary, or keywords, then read the matching `plan/` docs to build context on architecture, exports, dependencies, and behavior.
2. **Then read the source** — inspect the corresponding files in `src/` (or root config/scripts) to verify exact implementation details or implement changes with full context.

## ⚠️ Plan ↔ Code Sync (MANDATORY on EVERY Code Change)
**Do not skip this. Do not defer it. Do not finish a task without it.**
Before finishing any task that changes code:

1. **Map each changed file to its plan file**:
   - `src/<path>/<file>.ts` → `plan/src/<path>/<file>.md`
   - Root config / script files → `plan/<name>.md` or `plan/scripts/<name>.md` (e.g., `package.json` → `plan/package.md`, `esbuild.js` → `plan/esbuild.md`, `scripts/sync-plan-docs.mjs` → `plan/scripts/sync-plan-docs.md`)
2. **Create / update / delete** the matching plan file (following the structured schema in [plan/AGENTS.md](./plan/AGENTS.md)):
   - New source file → create its mirrored plan `.md` with frontmatter + empty `AUTO:REFS` / `AUTO:DEPS` markers.
   - Renamed / moved / deleted source file → rename / move / delete its plan `.md`.
   - Changed behavior, exports, signatures, command IDs, or data structures → update the human-authored semantic sections.
3. **Run `npm run docs:sync`** so `scripts/sync-plan-docs.mjs` regenerates `exports`, `depends_on`, `type_depends_on`, `used_by_count`, `used_by`, `doc_hash`, `AUTO:REFS`, `AUTO:DEPS`, and [plan/INDEX.md](./plan/INDEX.md), then verify with `npm run docs:check`.
4. **Update [plan/README.md](./plan/README.md)** when a subsystem, runtime boundary, or end-to-end flow is added, removed, or changes status, and keep its links valid (individual file lookup is handled automatically by `plan/INDEX.md`).
5. **Verify the plan describes the code accurately**, checking at least:
   - Exported names, function/class signatures, and return types.
   - Command IDs and `package.json` contributions (`commands`, `menus`, `when` clauses).
   - Behavior steps, edge cases, and error handling.
   - No "Planned"/"TBD" wording for things that are already implemented.
6. **If the plan and code disagree and the intended behavior is unclear, ask the user** instead of guessing which one is correct.
7. **In the final response, ALWAYS state which plan files were updated** (or explicitly confirm none were needed).

## Planning-First Workflow
- For new features, write or update the plan in `plan/` first, then implement the code to match it.

## Code Quality
- Use the dev `logger` (`src/utils/logger/logger.ts`) instead of raw `console.*` calls.
- After changes, run `npm run check-types` and `npm run lint` and fix any errors.

## ✅ Definition of Done (Check Before Every Final Response)
- [ ] **Plan ↔ code sync done** — every changed source file has its matching `plan/` file updated.
- [ ] `npm run docs:sync` and `npm run docs:check` pass (`plan/INDEX.md`, `AUTO:REFS`, `AUTO:DEPS`, and `doc_hash` up to date).
- [ ] `plan/README.md` updated if a subsystem, architecture boundary, or flow changed.
- [ ] `npm run check-types` and `npm run lint` pass.
- [ ] Final response lists the plan files updated.

> [!CAUTION]
> Finishing a code change without updating `plan/` is treated as an **incomplete task**.
