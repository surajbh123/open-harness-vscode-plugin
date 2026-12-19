---
source: src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Renders the completed assistant response action footer with 1-click Copy Markdown feedback and compact token/cost usage stats.
keywords: [response-footer, copy-markdown, usage-stats, assistant-turn, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ResponseFooterOptions
  - renderResponseFooter
depends_on:
  - src/stateStore/messageStore.ts
  - src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
doc_hash: 78d5bef8f57e
---

# `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts`

## Purpose
Attaches a lightweight footer bar to completed assistant turns so users can copy the full raw Markdown response in one click and view optional token/USD usage metrics.

## Public Contract & References
### Behaviour & Side Effects
- `renderResponseFooter(options)`: Builds `.hk-response-footer` with a `Copy` button (reading `options.getRawText()`, copying via `copyTextToClipboard`, and showing `Copied` confirmation for 1.6 s) and a compact right-aligned usage summary (`in` / `out` / `$cost`) whenever non-zero usage metadata is available.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ResponseFooterOptions` | interface | _local / re-exported_ |
| `renderResponseFooter` | `(options: ResponseFooterOptions) -> HTMLDivElement` | `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` (`upsertResponseFooter()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal dependencies:**
  - `src/stateStore/messageStore.ts` — `MessageUsageRecord`
  - `src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts` — `copyTextToClipboard`
<!-- AUTO:DEPS:END -->
