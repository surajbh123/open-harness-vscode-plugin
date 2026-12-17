# AGENTS.md

## Project Overview
This repository is for building a VS Code plugin (extension).

## `plan/` Folder Purpose
- The `plan/` directory holds planning documents, design notes, and specifications for the project.
- As the project grows, `plan/` will mimic the actual project structure and follow the same folder hierarchy.
- `plan/ideas/` is a dedicated space for brainstorming and storing future ideas to implement later (does not mirror `src/`).
- `plan/ideas/temp/` holds temporary working files used only for drafting/building plans and will be deleted later — do not treat its contents as permanent documentation or reference it from long-lived `plan/` files.
- **Never include test-related files or folders** (e.g., `test/`, `*.test.md`) in `plan/`.

## Agent Guidelines
- Keep plans concise, clear, and aligned with the corresponding part of the codebase.
- Follow the project's folder hierarchy under `plan/` once the project structure is established.
- Never add test-related files, folders, or test plans inside `plan/`.
- Update relevant plan files when architecture or feature requirements change.

## Code Documentation (TypeScript)
- Add a concise JSDoc comment (`/** ... */`) above every TypeScript function, method, and class member you create or modify.
- Describe **what** the method does and **why** (business intent or edge cases), not a line-by-line restatement of the code.
- Keep comments to 1–10 sentences. Do not add `@param` or `@returns` tags unless a parameter has non-obvious constraints or side effects (rely on TypeScript types instead).
- Avoid filler phrases (e.g., "This function is responsible for...", "Helper method to..."). Start directly with an action verb (e.g., "Calculates...", "Validates...", "Fetches...").
- **Document complex methods in detail:** For non-trivial methods, expand the JSDoc to explain the core behavior, note key library features or APIs used, include a brief `@example`, and link related internal symbols or external docs using `{@link SymbolName}` or `@see`.
- **Keep simple methods to one line:** For straightforward getters, simple value transformations, or single-line operations, a single sentence is sufficient.
