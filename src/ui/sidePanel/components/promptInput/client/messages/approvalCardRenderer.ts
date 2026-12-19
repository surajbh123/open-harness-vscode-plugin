import type { AgentQuestionViewModel, ToolApprovalViewModel } from '../../config';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';

/**
 * Renders an inline cooperative tool-approval card (`Allow Once`, `Allow for Session`,
 * `Deny`, `Cancel Turn`) inside an assistant turn bubble and dispatches `resolveToolApproval`.
 */
export function renderToolApprovalCard(
	request: ToolApprovalViewModel,
	state: ComposerState,
	vscode: VsCodeWebviewApi,
	conversationId?: string
): HTMLDivElement {
	const boundConversationId = conversationId ?? state.activeConversationId ?? undefined;
	const card = document.createElement('div');
	card.className = 'hk-approval-card';
	card.dataset.approvalRequestId = request.requestId;

	const header = document.createElement('div');
	header.className = 'hk-approval-header';
	if (state.icons.shield) {
		header.insertAdjacentHTML('beforeend', state.icons.shield);
	}
	const title = document.createElement('span');
	title.className = 'hk-approval-title';
	title.textContent = request.title;
	header.appendChild(title);
	card.appendChild(header);

	if (request.details) {
		const details = document.createElement('pre');
		details.className = 'hk-approval-details';
		details.textContent = request.details;
		card.appendChild(details);
	}

	const actions = document.createElement('div');
	actions.className = 'hk-approval-actions';

	const options =
		request.options.length > 0
			? request.options
			: [
					{ optionId: 'allow_once', decision: 'allow_once' as const, label: 'Allow Once' },
					{
						optionId: 'allow_session',
						decision: 'allow_session' as const,
						label: 'Allow for Session',
					},
					{ optionId: 'deny', decision: 'deny' as const, label: 'Deny' },
					{
						optionId: 'cancel_turn',
						decision: 'cancel_turn' as const,
						label: 'Cancel Turn',
					},
				];

	for (const option of options) {
		const btn = document.createElement('button');
		btn.type = 'button';
		const isPrimary =
			option.decision === 'allow_once' || option.decision === 'allow_session';
		const isDanger = option.decision === 'deny' || option.decision === 'cancel_turn';
		btn.className =
			'hk-approval-btn' +
			(isPrimary ? ' hk-approval-btn--primary' : '') +
			(isDanger ? ' hk-approval-btn--danger' : '');
		btn.textContent = option.label;
		btn.addEventListener('click', () => {
			vscode.postMessage({
				type: 'resolveToolApproval',
				conversationId: boundConversationId,
				requestId: request.requestId,
				decision: option.decision,
			});
			actions.replaceChildren();
			const resolved = document.createElement('span');
			resolved.className = 'hk-approval-resolved';
			resolved.textContent = `Resolved: ${option.label}`;
			actions.appendChild(resolved);
			card.classList.add('is-resolved');
		});
		actions.appendChild(btn);
	}

	card.appendChild(actions);
	return card;
}

/**
 * Renders an inline structured multi-choice `ask_user` question card inside an
 * assistant turn bubble and dispatches `resolveAgentQuestion` when submitted.
 */
export function renderAgentQuestionCard(
	request: AgentQuestionViewModel,
	state: ComposerState,
	vscode: VsCodeWebviewApi,
	conversationId?: string
): HTMLDivElement {
	const boundConversationId = conversationId ?? state.activeConversationId ?? undefined;
	const card = document.createElement('div');
	card.className = 'hk-question-card';
	card.dataset.questionRequestId = request.requestId;

	const selections = new Map<string, Set<string>>();

	const header = document.createElement('div');
	header.className = 'hk-approval-header';
	if (state.icons.alert) {
		header.insertAdjacentHTML('beforeend', state.icons.alert);
	}
	const title = document.createElement('span');
	title.className = 'hk-approval-title';
	title.textContent = 'Agent needs your input';
	header.appendChild(title);
	card.appendChild(header);

	for (const question of request.questions) {
		const qSet = new Set<string>();
		selections.set(question.id, qSet);

		const block = document.createElement('div');
		block.className = 'hk-question-block';

		const promptEl = document.createElement('div');
		promptEl.className = 'hk-question-prompt';
		promptEl.textContent = question.question;
		block.appendChild(promptEl);

		const optsWrap = document.createElement('div');
		optsWrap.className = 'hk-question-options';

		for (const opt of question.options) {
			const optBtn = document.createElement('button');
			optBtn.type = 'button';
			optBtn.className = 'hk-question-opt-btn';
			optBtn.textContent = opt.label;
			if (opt.description) {
				optBtn.title = opt.description;
			}
			optBtn.addEventListener('click', () => {
				if (question.multiSelect) {
					if (qSet.has(opt.id)) {
						qSet.delete(opt.id);
						optBtn.classList.remove('is-selected');
					} else {
						qSet.add(opt.id);
						optBtn.classList.add('is-selected');
					}
				} else {
					qSet.clear();
					qSet.add(opt.id);
					optsWrap
						.querySelectorAll('.hk-question-opt-btn')
						.forEach((el) => el.classList.remove('is-selected'));
					optBtn.classList.add('is-selected');
				}
			});
			optsWrap.appendChild(optBtn);
		}

		block.appendChild(optsWrap);
		card.appendChild(block);
	}

	const footer = document.createElement('div');
	footer.className = 'hk-approval-actions';

	const submitBtn = document.createElement('button');
	submitBtn.type = 'button';
	submitBtn.className = 'hk-approval-btn hk-approval-btn--primary';
	submitBtn.textContent = 'Submit Answer';
	submitBtn.addEventListener('click', () => {
		const answers: Record<string, string[]> = {};
		for (const [qId, chosen] of selections.entries()) {
			answers[qId] = [...chosen];
		}
		vscode.postMessage({
			type: 'resolveAgentQuestion',
			conversationId: boundConversationId,
			requestId: request.requestId,
			answers,
		});
		footer.replaceChildren();
		const resolved = document.createElement('span');
		resolved.className = 'hk-approval-resolved';
		resolved.textContent = 'Answer submitted';
		footer.appendChild(resolved);
		card.classList.add('is-resolved');
	});
	footer.appendChild(submitBtn);
	card.appendChild(footer);

	return card;
}
