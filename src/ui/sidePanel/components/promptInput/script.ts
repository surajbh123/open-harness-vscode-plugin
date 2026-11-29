import { DEFAULT_PROMPT_INPUT_CONFIG, PromptInputConfig } from './config';
import { PROMPT_INPUT_ICONS } from './icons';

/** Serializes JSON safely for embedding inside an inline `<script>` tag. */
function serializeForScript(value: unknown): string {
	return JSON.stringify(value)
		.replace(/</g, '\\u003c')
		.replace(/>/g, '\\u003e')
		.replace(/&/g, '\\u0026');
}

/**
 * Generates the inline webview script that acquires the VS Code webview API, handles
 * textarea submission (`Enter` to send, `Shift+Enter` for newline), manages customizable
 * option interactions and dynamic `updateConfig` updates, and renders printed messages
 * safely via `textContent`.
 *
 * @example
 * const script = getPromptInputScript(DEFAULT_PROMPT_INPUT_CONFIG);
 */
export function getPromptInputScript(
	initialConfig: PromptInputConfig = DEFAULT_PROMPT_INPUT_CONFIG
): string {
	const serializedConfig = serializeForScript(initialConfig);
	const serializedIcons = serializeForScript(PROMPT_INPUT_ICONS);

	return `
		(function () {
			const vscode = window.__hkVsCodeApi || (window.__hkVsCodeApi = acquireVsCodeApi());
			const messageList = document.getElementById('message-list');
			const emptyState = document.getElementById('empty-state');
			const promptForm = document.getElementById('prompt-form');
			const promptInput = document.getElementById('prompt-input');
			const sendButton = document.getElementById('send-button');
			const hintBar = document.getElementById('hint-bar');
			const hintTextEl = document.getElementById('hint-text');
			const hintShortcutEl = document.getElementById('hint-shortcut');
			const topOptionsEl = document.getElementById('top-options');
			const footerLeftEl = document.getElementById('footer-left-options');
			const footerRightEl = document.getElementById('footer-right-actions');

			let currentConfig = ${serializedConfig};
			const ICONS = ${serializedIcons};
			const optionValues = {};

			function getAllOptions(config) {
				return [
					...(config.topOptions || []),
					...(config.footerLeftOptions || []),
					...(config.footerRightActions || [])
				];
			}

			function seedOptionValues(config) {
				for (const item of getAllOptions(config)) {
					if (item.enabled === false) {
						continue;
					}
					if (item.value !== undefined) {
						optionValues[item.id] = item.value;
					}
				}
			}

			function findOptionById(optionId) {
				return getAllOptions(currentConfig).find((item) => item.id === optionId);
			}

			function buildOptionButton(item) {
				const btn = document.createElement('button');
				btn.type = 'button';
				btn.dataset.optionId = item.id;
				btn.dataset.variant = item.variant;
				const tooltip = item.tooltip || item.label || item.id;
				btn.title = tooltip;
				btn.setAttribute('aria-label', tooltip);

				const currentVal = optionValues[item.id] !== undefined ? optionValues[item.id] : item.value;
				const iconMarkup = item.icon && ICONS[item.icon] ? ICONS[item.icon] : '';

				if (item.variant === 'icon') {
					btn.className = 'hk-icon-btn' + (currentVal === true ? ' is-active' : '');
					btn.innerHTML = iconMarkup;
					return btn;
				}

				if (item.variant === 'dropdown') {
					btn.className = 'hk-dropdown-btn';
					btn.innerHTML = iconMarkup;
					const labelSpan = document.createElement('span');
					labelSpan.className = 'hk-option-label';
					labelSpan.textContent = typeof currentVal === 'string' ? currentVal : (item.label || '');
					btn.appendChild(labelSpan);
					btn.insertAdjacentHTML('beforeend', ICONS.chevron || '');
					return btn;
				}

				const isDashed = item.variant === 'dashed';
				btn.className = (isDashed ? 'hk-pill hk-pill-dashed' : 'hk-pill') + (!isDashed && currentVal === true ? ' is-active' : '');
				btn.innerHTML = iconMarkup;
				const labelSpan = document.createElement('span');
				labelSpan.className = 'hk-option-label';
				labelSpan.textContent = item.label || '';
				btn.appendChild(labelSpan);
				return btn;
			}

			function renderSlot(container, items) {
				container.replaceChildren();
				for (const item of items || []) {
					if (item.enabled === false) {
						continue;
					}
					container.appendChild(buildOptionButton(item));
				}
			}

			function applyConfig(config) {
				currentConfig = config;
				seedOptionValues(config);
				promptInput.placeholder = config.placeholder || 'Describe what to build';

				if (config.headerHint) {
					hintBar.classList.remove('is-hidden');
					hintTextEl.textContent = config.headerHint.text || '';
					hintShortcutEl.textContent = config.headerHint.shortcut || '';
				} else {
					hintBar.classList.add('is-hidden');
				}

				renderSlot(topOptionsEl, config.topOptions);
				renderSlot(footerLeftEl, config.footerLeftOptions);
				renderSlot(footerRightEl, config.footerRightActions);
			}

			function updateSendButtonState() {
				sendButton.disabled = promptInput.value.trim().length === 0;
			}

			function autoResizeTextarea() {
				promptInput.style.height = 'auto';
				promptInput.style.height = Math.min(promptInput.scrollHeight, 160) + 'px';
			}

			function appendMessageElement(message) {
				if (emptyState) {
					emptyState.style.display = 'none';
				}
				const item = document.createElement('div');
				item.className = 'hk-message-item';
				item.dataset.messageId = message.id;
				item.textContent = message.text;
				messageList.appendChild(item);
				messageList.scrollTop = messageList.scrollHeight;
			}

			function syncMessages(messages) {
				const existingItems = messageList.querySelectorAll('.hk-message-item');
				existingItems.forEach((node) => node.remove());

				if (!messages || messages.length === 0) {
					if (emptyState) {
						emptyState.style.display = '';
					}
					return;
				}

				for (const message of messages) {
					appendMessageElement(message);
				}
			}

			function submitPrompt() {
				const text = promptInput.value.trim();
				if (!text) {
					return;
				}
				vscode.postMessage({
					type: 'sendMessage',
					text,
					selectedOptions: { ...optionValues }
				});
				promptInput.value = '';
				autoResizeTextarea();
				updateSendButtonState();
				promptInput.focus();
			}

			function handleOptionClick(event) {
				const button = event.target.closest('button[data-option-id]');
				if (!button) {
					return;
				}
				const optionId = button.dataset.optionId;
				const option = findOptionById(optionId);
				if (!option) {
					return;
				}

				let nextValue = optionValues[optionId];

				if (option.variant === 'dropdown' && Array.isArray(option.choices) && option.choices.length > 0) {
					const currentIndex = option.choices.indexOf(nextValue);
					nextValue = option.choices[(currentIndex + 1) % option.choices.length];
					optionValues[optionId] = nextValue;
					const labelSpan = button.querySelector('.hk-option-label');
					if (labelSpan) {
						labelSpan.textContent = nextValue;
					}
				} else if (typeof option.value === 'boolean') {
					nextValue = !(optionValues[optionId] === true);
					optionValues[optionId] = nextValue;
					button.classList.toggle('is-active', nextValue);
				}

				vscode.postMessage({
					type: 'optionAction',
					optionId,
					value: nextValue
				});
			}

			seedOptionValues(currentConfig);

			promptForm.addEventListener('submit', (event) => {
				event.preventDefault();
				submitPrompt();
			});

			promptForm.addEventListener('click', handleOptionClick);

			promptInput.addEventListener('input', () => {
				autoResizeTextarea();
				updateSendButtonState();
			});

			promptInput.addEventListener('keydown', (event) => {
				if (event.key === 'Enter' && !event.shiftKey) {
					event.preventDefault();
					submitPrompt();
				}
			});

			window.addEventListener('message', (event) => {
				const data = event.data;
				if (!data || typeof data.type !== 'string') {
					return;
				}
				if (data.type === 'syncMessages') {
					syncMessages(data.messages);
				} else if (data.type === 'messageAdded' && data.message) {
					appendMessageElement(data.message);
				} else if (data.type === 'updateConfig' && data.config) {
					applyConfig(data.config);
				}
			});

			updateSendButtonState();
			vscode.postMessage({ type: 'ready' });
		})();
	`;
}
