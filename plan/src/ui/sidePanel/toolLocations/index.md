---
source: src/ui/sidePanel/toolLocations/index.ts
runtime: extension-host
layer: service
domain: side-panel
tier: minimal
status: active
stability: internal
summary: Barrel re-exporting synchronous tool location extraction and the async cached ToolLocationVerifier service.
keywords: [tool-locations, barrel, path-verification, fallback-resolution]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - extractRawToolLocationsSync
  - ToolLocationVerifier
  - ToolLocationCandidateInput
  - VerifiedToolLocation
depends_on:
  - src/ui/sidePanel/toolLocations/toolLocationVerifier.ts
used_by_count: 1
used_by:
  - src/ui/sidePanel/harnessMessageHandler.ts
doc_hash: 3c939a41cf9a
---

# `src/ui/sidePanel/toolLocations/index.ts`

## Purpose
Public barrel entry point for the `toolLocations` host service folder, re-exporting candidate extraction helpers and `ToolLocationVerifier`.

## Public Contract & References
<!-- AUTO:REFS:START -->
**Re-exports:**
- From `src/ui/sidePanel/toolLocations/toolLocationVerifier.ts`: `extractRawToolLocationsSync`, `ToolLocationVerifier`, `ToolLocationCandidateInput`, `VerifiedToolLocation`
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/toolLocations/toolLocationVerifier.ts` — `extractRawToolLocationsSync`, `ToolLocationCandidateInput`, `ToolLocationVerifier`, `VerifiedToolLocation`
<!-- AUTO:DEPS:END -->
