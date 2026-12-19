---
source: src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Composes the completed assistant response footer from modular export actions and expandable per-message telemetry sub-components.
keywords: [response-footer, copy-markdown, download-txt, usage-stats, response-time, assistant-turn, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ResponseFooterOptions
  - renderResponseFooter
depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts
type_depends_on:
  - src/stateStore/messageTypes.ts
  - src/ui/sidePanel/components/promptInput/client/state/composerState.ts
used_by_count: 2
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts
doc_hash: 48a045db0517
---

# `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts`

## Purpose
Attaches a modular action and telemetry footer bar to every completed assistant turn, composing `responseExportComponent` (Copy, Download raw `.txt`, Open Raw in Editor) and `responseMetricsComponent` (response time, tokens spent, USD cost, tool call count, completion clock time, expandable Response Details drawer, and Copy Stats).

## Public Contract & References
### Behaviour & Side Effects
- `renderResponseFooter(options)`: Builds `.hk-response-footer` with a top `.hk-response-footer-bar` combining `renderResponseExportActions(...)` on the left and `renderResponseMetrics(...).summaryButton` on the right, followed by the collapsible `.hk-response-details` telemetry panel below.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ResponseFooterOptions` | interface | _local / re-exported_ |
| `renderResponseFooter` | `(options: ResponseFooterOptions) -> HTMLDivElement` | `src/ui/sidePanel/components/promptInput/client/messages/assistantTurnRenderer.ts` (`upsertResponseFooter()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/responseExportComponent.ts` — `renderResponseExportActions`
  - `src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts` — `renderResponseMetrics`
- **Internal type-only dependencies:**
  - `src/stateStore/messageTypes.ts` — `ChatMessageStatus`, `MessageUsageRecord`
  - `src/ui/sidePanel/components/promptInput/client/state/composerState.ts` — `VsCodeWebviewApi`
<!-- AUTO:DEPS:END -->
