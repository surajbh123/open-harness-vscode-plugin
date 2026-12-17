# `src/ui/sidePanel/components/promptInput/client/messages/approvalCardRenderer.ts`

## Purpose
Renders inline cooperative tool-approval cards (`Allow Once`, `Allow for Session`, `Deny`, `Cancel Turn`) and multi-choice `ask_user` question cards inside `#message-list`.

## Exports
- `renderToolApprovalCard(request, state, vscode): HTMLDivElement` — builds `.hk-approval-card` with tool title, optional formatted details, and action buttons that post `resolveToolApproval` and transition the card to `.is-resolved`.
- `renderAgentQuestionCard(request, state, vscode): HTMLDivElement` — builds `.hk-question-card` supporting single- and multi-select option toggles and a `Submit Answer` button posting `resolveAgentQuestion`.
