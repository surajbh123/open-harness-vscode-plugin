# `src/ui/sidePanel/components/promptInput/client/messages/toolCallCardRenderer.ts`

## Purpose
Renders and updates live tool execution cards (`pending` → `running` → `completed` / `failed`) inside assistant turn bubbles, including kind badges, clickable file location pills, and 1-click native VS Code diff preview triggers.

## Exports
- `renderToolCallCard(toolCall, state, vscode): HTMLDivElement` — builds `.hk-tool-card` with kind badge, title, status pill, optional `View Diff` button (posting `{ type: 'openDiffPreview', toolCallId }`), and clickable file location pills (posting `openContextItem`).
- `upsertToolCallCard(bubbleEl, toolCall, state, vscode): void` — inserts or replaces the matching `[data-tool-call-id]` card inside `.hk-tool-list`.
