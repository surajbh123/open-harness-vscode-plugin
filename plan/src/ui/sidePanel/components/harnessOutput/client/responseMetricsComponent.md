---
source: src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts
runtime: webview
layer: webview-ui
domain: side-panel
tier: standard
status: active
stability: internal
summary: Renders compact per-message telemetry pills (duration, tokens spent, cost, tool calls, time) and a lazy expandable Response Details breakdown with Copy Stats.
keywords: [response-metrics, tokens-spent, response-time, telemetry, copy-stats, webview-ui]
# --- Auto-managed by docs:sync (do not edit manually) ---
exports:
  - ResponseMetricsData
  - ResponseMetricsElements
  - formatCompactTokens
  - formatDurationMs
  - formatShortTime
  - renderResponseMetrics
depends_on:
  - src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts
type_depends_on:
  - src/stateStore/messageTypes.ts
used_by_count: 3
used_by:
  - src/ui/sidePanel/components/harnessOutput/client/index.ts
  - src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts
  - src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts
doc_hash: 22d4adcbd0ee
---

# `src/ui/sidePanel/components/harnessOutput/client/responseMetricsComponent.ts`

## Purpose
Modular telemetry sub-component of the completed assistant response footer. Displays at-a-glance per-message metrics (response duration, total tokens spent, USD cost, tool call count, and local completion timestamp) as a clickable summary pill strip paired with a lazily populated collapsible Response Details drawer.

## Public Contract & References
### Behaviour & Side Effects
- `formatCompactTokens(count)`: Formats token counts compactly (`1250` -> `1.3k`, `1500000` -> `1.5M`).
- `formatDurationMs(durationMs)`: Formats elapsed turn durations into `ms`, `s`, or `Xm Ys`.
- `formatShortTime(epochMs, includeSeconds?)`: Formats epoch timestamps into local `HH:MM` or `HH:MM:SS`.
- `renderResponseMetrics(data)`: Returns `{ summaryButton, detailsPanel }`:
  - `summaryButton` (`.hk-response-metrics-toggle`): Renders compact pills for response time, total tokens spent, USD cost, tool call count, and completion clock time with a rotating chevron and full hover tooltip.
  - `detailsPanel` (`.hk-response-details`, hidden until first toggle): Lazily populates a responsive stats grid (Harness, Model, Response Time, Time to First Token, Total / Input / Output / Cached Input with clamped hit % / Reasoning tokens, Throughput `tok/s`, Est. Cost, Tool Calls, Output Size in words & chars, Completed At, and non-completed Status) plus a `Copy Stats` action. Guards against legacy persisted usage records where `cachedInputTokens > inputTokens` by adding `cachedInputTokens` into effective input tokens for totals, tooltips, and cache hit rate.

<!-- AUTO:REFS:START -->
| Symbol | Signature / Kind | Callers / Usage |
| --- | --- | --- |
| `ResponseMetricsData` | interface | _local / re-exported_ |
| `ResponseMetricsElements` | interface | _local / re-exported_ |
| `formatCompactTokens` | `(count: number) -> string` | _entry point / internal_ |
| `formatDurationMs` | `(durationMs: number) -> string` | _entry point / internal_ |
| `formatShortTime` | `(epochMs: number, includeSeconds?) -> string` | `src/ui/sidePanel/components/promptInput/client/messages/messageListController.ts` (`buildMessageElement()`) |
| `renderResponseMetrics` | `(data: ResponseMetricsData) -> ResponseMetricsElements` | `src/ui/sidePanel/components/harnessOutput/client/responseFooterComponent.ts` (`renderResponseFooter()`) |
<!-- AUTO:REFS:END -->

## Dependencies & Boundaries
<!-- AUTO:DEPS:START -->
- **Internal runtime dependencies:**
  - `src/ui/sidePanel/components/harnessOutput/client/codeBlockComponent.ts` — `copyTextToClipboard`
- **Internal type-only dependencies:**
  - `src/stateStore/messageTypes.ts` — `ChatMessageStatus`, `MessageUsageRecord`
<!-- AUTO:DEPS:END -->
