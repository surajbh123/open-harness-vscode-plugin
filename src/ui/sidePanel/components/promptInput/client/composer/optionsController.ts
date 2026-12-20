import { UI_TEXT } from '../../../../../../constants';
import type { PromptOptionValue } from '../../../../../../stateStore/messageTypes';
import type {
	HarnessItemConnectionStatus,
	HarnessStateSnapshot,
	PromptInputConfig,
	PromptOptionItem,
} from '../../config';
import type { ComposerState, VsCodeWebviewApi } from '../state/composerState';

/** DOM element references managed by the composer options controller. */
export interface OptionsControllerElements {
	promptForm: HTMLFormElement;
	promptInput: HTMLTextAreaElement;
	hintBar: HTMLElement | null;
	hintStatusDotEl: HTMLElement | null;
	hintTextEl: HTMLElement | null;
	hintShortcutEl: HTMLElement | null;
	contextMeterEl: HTMLElement | null;
	contextMeterFillEl: HTMLElement | null;
	contextMeterLabelEl: HTMLElement | null;
	compactTriggerBtn: HTMLButtonElement | null;
	topOptionsEl: HTMLElement | null;
	footerLeftEl: HTMLElement | null;
	footerRightEl: HTMLElement | null;
	optionDropdownEl: HTMLElement | null;
}

/** Controller interface for composer toolbar options, floating dropdowns, and harness telemetry. */
export interface OptionsController {
	applyConfig(config: PromptInputConfig): void;
	applyHarnessState(snapshot: HarnessStateSnapshot): void;
	closeDropdown(): void;
	handleKeyDown(event: KeyboardEvent): boolean;
}

/** Internal entry rendered inside the floating `#option-dropdown` menu. */
interface DropdownMenuEntry {
	id: string;
	label: string;
	description?: string;
	badge?: string;
	badgeVariant?: HarnessItemConnectionStatus;
	statusDot?: 'available' | 'not_installed' | 'error' | HarnessItemConnectionStatus;
	selected: boolean;
	disabled?: boolean;
	section?: string;
	action?: {
		icon: string;
		title: string;
		spinning?: boolean;
		disabled?: boolean;
		onClick: () => void;
	};
	onSelect: () => void;
}

/** Formats an optional token count into a compact badge string (e.g. `200k`, `1M`). */
function formatContextWindowBadge(maxInputTokens?: number): string | undefined {
	if (!maxInputTokens || maxInputTokens <= 0) {
		return undefined;
	}
	if (maxInputTokens >= 1_000_000) {
		const m = maxInputTokens / 1_000_000;
		return Number.isInteger(m) ? `${m}M` : `${m.toFixed(1)}M`;
	}
	return `${Math.round(maxInputTokens / 1000)}k`;
}

/** Formats a discovered harness CLI version without duplicating a leading `v` or product prefix. */
function formatHarnessVersion(version?: string): string {
	if (!version) {
		return 'Installed';
	}
	return /^\d+\.\d+/.test(version) ? `v${version}` : version;
}

/** Maps a per-harness connection status into a short badge label for the Agent dropdown. */
function getConnectionBadgeLabel(status: HarnessItemConnectionStatus): string {
	switch (status) {
		case 'ready':
			return 'Ready';
		case 'testing':
			return 'Testing…';
		case 'auth_required':
			return 'Auth';
		case 'error':
			return 'Failed';
		case 'untested':
		default:
			return 'Idle';
	}
}

/** Returns a flattened list of all configured option items across every composer slot. */
function getAllOptions(config: PromptInputConfig): PromptOptionItem[] {
	return [
		...(config.topOptions ?? []),
		...(config.footerLeftOptions ?? []),
		...(config.footerRightActions ?? []),
	];
}

/** Resolves a human-readable connection status label for the `#hint-bar`. */
function formatConnectionStatus(snapshot: HarnessStateSnapshot): string {
	const activeHarness = snapshot.availableHarnesses.find(
		(h) => h.id === snapshot.activeHarnessId
	);
	const name = activeHarness?.displayName ?? snapshot.activeHarnessId ?? 'Agent';

	if (snapshot.activeTurn) {
		return `${name} · Generating…`;
	}
	switch (snapshot.connectionState) {
		case 'connecting':
			return `${name} · Connecting…`;
		case 'ready':
			return `${name} · Ready`;
		case 'auth_required':
			return `${name} · Sign in required`;
		case 'error':
			return `${name} · Error`;
		case 'disconnected':
		default:
			if (snapshot.availableHarnesses.length === 0) {
				return UI_TEXT.HEADER_HINT_TEXT;
			}
			return activeHarness?.status === 'available'
				? `${name} · Idle`
				: `${name} · Not detected`;
	}
}

/**
 * Manages declarative toolbar options (`+ Add`, `Agent`, `Default`,
 * `Model`, `Effort`, settings, mic), floating dropdown menus with keyboard navigation,
 * and dynamic harness state synchronization.
 */
export function createOptionsController(
	state: ComposerState,
	elements: OptionsControllerElements,
	vscode: VsCodeWebviewApi,
	onDisplayModeChange: () => void
): OptionsController {
	let activeDropdownEntries: DropdownMenuEntry[] = [];
	let focusedIndex = -1;

	/** Returns true when a harness is selected and its connection state is `ready`. */
	function isHarnessReady(): boolean {
		return Boolean(state.harness.activeHarnessId) && state.harness.connectionState === 'ready';
	}

	/** Syncs body-level classes so sibling panes (e.g. Bookmarks) react while the harness dropdown is open. */
	function syncBodyHarnessClasses(): void {
		document.body.classList.toggle(
			'hk-harness-dropdown-open',
			state.openOptionDropdownId === 'agent'
		);
	}

	/** Populates the local option state map from enabled items with initial values. */
	function seedOptionValues(config: PromptInputConfig): void {
		for (const item of getAllOptions(config)) {
			if (item.enabled === false) {
				continue;
			}
			if (item.value !== undefined && state.optionValues[item.id] === undefined) {
				state.optionValues[item.id] = item.value;
			}
		}
	}

	/** Finds an option item in the active configuration by its ID. */
	function findOptionById(optionId: string): PromptOptionItem | undefined {
		return getAllOptions(state.config).find((item) => item.id === optionId);
	}

	/** Resolves the display label for a dropdown button from live harness state or legacy config. */
	function resolveDropdownLabel(item: PromptOptionItem): string {
		if (item.id === 'agent') {
			const active = state.harness.availableHarnesses.find(
				(h) => h.id === state.harness.activeHarnessId
			);
			if (active) {
				return active.displayName;
			}
		} else if (item.id === 'default') {
			const activeMode = state.harness.modes.find(
				(m) => m.id === state.harness.currentModeId
			);
			if (activeMode) {
				return activeMode.label;
			}
		} else if (item.id === 'efficiency') {
			const activeModel = state.harness.models.find(
				(m) => m.id === state.harness.currentModelId
			);
			if (activeModel) {
				return activeModel.label;
			}
		} else if (item.id === 'effort') {
			const activeEffort = state.harness.effortLevels.find(
				(e) => e.id === state.harness.currentEffortId
			);
			if (activeEffort) {
				return activeEffort.label;
			}
		}

		const currentVal =
			state.optionValues[item.id] !== undefined ? state.optionValues[item.id] : item.value;
		if (typeof currentVal === 'string' && currentVal.length > 0) {
			return currentVal;
		}
		return item.label || '';
	}

	/** Builds a styled button element for a single composer option item. */
	function buildOptionButton(item: PromptOptionItem): HTMLButtonElement {
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.dataset.optionId = item.id;
		btn.dataset.variant = item.variant;
		const tooltip = item.tooltip || item.label || item.id;
		btn.title = tooltip;
		btn.setAttribute('aria-label', tooltip);

		const currentVal =
			state.optionValues[item.id] !== undefined ? state.optionValues[item.id] : item.value;
		const iconMarkup = item.icon && state.icons[item.icon] ? state.icons[item.icon] : '';

		if (item.variant === 'icon') {
			btn.className = 'hk-icon-btn' + (currentVal === true ? ' is-active' : '');
			btn.innerHTML = iconMarkup;
			return btn;
		}

		if (item.variant === 'dropdown') {
			const isOpen = state.openOptionDropdownId === item.id;
			const isGatedByHarness =
				(item.id === 'efficiency' || item.id === 'effort') && !isHarnessReady();
			btn.className =
				'hk-dropdown-btn' +
				(isOpen ? ' is-open' : '') +
				(isGatedByHarness ? ' is-disabled' : '');
			btn.disabled = isGatedByHarness;
			if (isGatedByHarness) {
				const disabledTip =
					item.id === 'efficiency'
						? 'Select and connect a harness to choose a model'
						: 'Select and connect a harness to choose reasoning effort';
				btn.title = disabledTip;
				btn.setAttribute('aria-label', disabledTip);
			}
			btn.setAttribute('aria-haspopup', 'listbox');
			btn.setAttribute('aria-expanded', String(isOpen));
			btn.innerHTML = iconMarkup;
			const labelSpan = document.createElement('span');
			labelSpan.className = 'hk-option-label';
			labelSpan.textContent = resolveDropdownLabel(item);
			btn.appendChild(labelSpan);
			btn.insertAdjacentHTML('beforeend', state.icons.chevron || '');
			return btn;
		}

		const isDashed = item.variant === 'dashed';
		btn.className =
			(isDashed ? 'hk-pill hk-pill-dashed' : 'hk-pill') +
			(!isDashed && currentVal === true ? ' is-active' : '');
		btn.innerHTML = iconMarkup;
		const labelSpan = document.createElement('span');
		labelSpan.className = 'hk-option-label';
		labelSpan.textContent = item.label || '';
		btn.appendChild(labelSpan);
		return btn;
	}

	/** Replaces all children in a composer slot container with enabled option buttons. */
	function renderSlot(container: HTMLElement | null, items: PromptOptionItem[] | undefined): void {
		if (!container) {
			return;
		}
		container.replaceChildren();
		for (const item of items ?? []) {
			if (item.enabled === false) {
				continue;
			}
			if (
				item.id === 'effort' &&
				isHarnessReady() &&
				state.harness.effortLevels.length === 0
			) {
				continue;
			}
			container.appendChild(buildOptionButton(item));
		}
	}

	/** Re-renders all three composer option slots to reflect updated config or harness state. */
	function renderAllSlots(): void {
		renderSlot(elements.topOptionsEl, state.config.topOptions);
		renderSlot(elements.footerLeftEl, state.config.footerLeftOptions);
		renderSlot(elements.footerRightEl, state.config.footerRightActions);
	}

	/** Closes the floating option dropdown menu and resets keyboard focus state. */
	function closeDropdown(): void {
		if (!state.openOptionDropdownId) {
			return;
		}
		state.openOptionDropdownId = null;
		activeDropdownEntries = [];
		focusedIndex = -1;
		if (elements.optionDropdownEl) {
			elements.optionDropdownEl.classList.add('is-hidden');
			elements.optionDropdownEl.replaceChildren();
		}
		syncDropdownButtonOpenClasses();
		syncBodyHarnessClasses();
	}

	/** Updates `.is-open` and `aria-expanded` on all dropdown buttons without rebuilding DOM. */
	function syncDropdownButtonOpenClasses(): void {
		const buttons = elements.promptForm.querySelectorAll<HTMLButtonElement>(
			'button[data-variant="dropdown"]'
		);
		buttons.forEach((btn) => {
			const isOpen = btn.dataset.optionId === state.openOptionDropdownId;
			btn.classList.toggle('is-open', isOpen);
			btn.setAttribute('aria-expanded', String(isOpen));
		});
	}

	/** Builds the list of selectable entries for a given dropdown option ID. */
	function buildDropdownEntries(option: PromptOptionItem): {
		title: string;
		entries: DropdownMenuEntry[];
	} {
		if (option.id === 'agent') {
			const availableOnly = state.harness.availableHarnesses.filter(
				(harness) => harness.status === 'available'
			);
			const entries: DropdownMenuEntry[] = availableOnly.map((harness) => {
				const connStatus: HarnessItemConnectionStatus =
					harness.connectionStatus ?? 'untested';
				const isTesting = connStatus === 'testing';
				const description =
					(connStatus === 'error' || connStatus === 'auth_required') &&
					harness.connectionError
						? harness.connectionError
						: formatHarnessVersion(harness.version);
				const actionTitle = isTesting
					? `Testing connection for ${harness.displayName}…`
					: connStatus === 'error' || connStatus === 'auth_required'
						? `Retry connection for ${harness.displayName}`
						: `Test connection for ${harness.displayName}`;

				return {
					id: harness.id,
					label: harness.displayName,
					description,
					badge: getConnectionBadgeLabel(connStatus),
					badgeVariant: connStatus,
					statusDot: connStatus,
					selected: harness.id === state.harness.activeHarnessId,
					disabled: false,
					action: {
						icon: 'refresh',
						title: actionTitle,
						spinning: isTesting,
						disabled: isTesting,
						onClick: () => {
							vscode.postMessage({
								type: 'testHarnessConnection',
								harnessId: harness.id,
							});
						},
					},
					onSelect: () => {
						state.optionValues.agent = harness.id;
						closeDropdown();
						vscode.postMessage({
							type: 'selectHarness',
							conversationId: state.activeConversationId ?? undefined,
							harnessId: harness.id,
						});
					},
				};
			});
			return { title: 'Select Agent Harness', entries };
		}

		if (option.id === 'default') {
			const entries: DropdownMenuEntry[] = state.harness.modes.map((mode) => ({
				id: mode.id,
				label: mode.label,
				description: mode.description,
				selected: mode.id === state.harness.currentModeId,
				onSelect: () => {
					state.optionValues.default = mode.id;
					closeDropdown();
					vscode.postMessage({
						type: 'setHarnessOption',
						conversationId: state.activeConversationId ?? undefined,
						key: 'mode',
						value: mode.id,
					});
				},
			}));
			return { title: 'Execution Mode', entries };
		}

		if (option.id === 'efficiency') {
			if (state.harness.models.length > 0) {
				const entries: DropdownMenuEntry[] = state.harness.models.map((model) => ({
					id: `model:${model.id}`,
					label: model.label,
					description: model.description,
					badge: formatContextWindowBadge(model.maxInputTokens),
					selected: model.id === state.harness.currentModelId,
					onSelect: () => {
						state.optionValues.efficiency = model.id;
						closeDropdown();
						vscode.postMessage({
							type: 'setHarnessOption',
							conversationId: state.activeConversationId ?? undefined,
							key: 'model',
							value: model.id,
						});
					},
				}));
				return { title: 'Select Model', entries };
			}
		}

		if (option.id === 'effort') {
			const entries: DropdownMenuEntry[] = state.harness.effortLevels.map((effort) => ({
				id: `effort:${effort.id}`,
				label: effort.label,
				description: effort.description,
				selected: effort.id === state.harness.currentEffortId,
				onSelect: () => {
					state.optionValues.effort = effort.id;
					closeDropdown();
					vscode.postMessage({
						type: 'setHarnessOption',
						conversationId: state.activeConversationId ?? undefined,
						key: 'effort',
						value: effort.id,
					});
				},
			}));
			return { title: 'Reasoning Effort', entries };
		}

		// Fallback to static config choices for backward compatibility.
		const currentVal = state.optionValues[option.id] ?? option.value;
		const entries: DropdownMenuEntry[] = (option.choices ?? []).map((choice) => ({
			id: choice,
			label: choice,
			selected: currentVal === choice,
			onSelect: () => {
				state.optionValues[option.id] = choice;
				closeDropdown();
				renderAllSlots();
				vscode.postMessage({
					type: 'optionAction',
					optionId: option.id,
					value: choice,
				});
			},
		}));
		return { title: option.label || option.id, entries };
	}

	/** Renders the floating `#option-dropdown` menu for the specified option item. */
	function openDropdown(option: PromptOptionItem): void {
		const container = elements.optionDropdownEl;
		if (!container) {
			return;
		}
		const { title, entries } = buildDropdownEntries(option);
		state.openOptionDropdownId = option.id;
		activeDropdownEntries = entries;
		focusedIndex = Math.max(
			0,
			entries.findIndex((entry) => entry.selected)
		);
		if (entries.length === 0) {
			focusedIndex = -1;
		}

		container.replaceChildren();

		const header = document.createElement('div');
		header.className = 'hk-option-dropdown-header';
		const titleEl = document.createElement('span');
		titleEl.className = 'hk-option-dropdown-title';
		titleEl.textContent = title;
		header.appendChild(titleEl);

		if (option.id === 'agent') {
			const isRefreshing = state.harness.isRefreshingHarnesses === true;
			const refreshBtn = document.createElement('button');
			refreshBtn.type = 'button';
			refreshBtn.className =
				'hk-option-dropdown-refresh-btn' + (isRefreshing ? ' is-refreshing' : '');
			refreshBtn.disabled = isRefreshing;
			refreshBtn.title = 'Refresh to detect newly installed agent harnesses';
			refreshBtn.setAttribute('aria-label', 'Refresh available agent harnesses');

			if (state.icons.refresh) {
				const iconSpan = document.createElement('span');
				iconSpan.className =
					'hk-option-dropdown-refresh-icon' + (isRefreshing ? ' is-spinning' : '');
				iconSpan.innerHTML = state.icons.refresh;
				refreshBtn.appendChild(iconSpan);
			}
			const labelSpan = document.createElement('span');
			labelSpan.textContent = isRefreshing ? 'Scanning…' : 'Refresh';
			refreshBtn.appendChild(labelSpan);

			refreshBtn.addEventListener('click', (event) => {
				event.stopPropagation();
				vscode.postMessage({ type: 'refreshHarnesses' });
			});
			header.appendChild(refreshBtn);
		}
		container.appendChild(header);

		if (state.harness.activeTurn && (option.id === 'agent' || option.id === 'efficiency')) {
			const notice = document.createElement('div');
			notice.className = 'hk-option-dropdown-notice';
			notice.textContent =
				'Turn in progress — selecting a new harness or model will apply after this response.';
			container.appendChild(notice);
		}

		const body = document.createElement('div');
		body.className = 'hk-option-dropdown-body';

		if (entries.length === 0) {
			const empty = document.createElement('div');
			empty.className = 'hk-option-dropdown-empty';
			empty.textContent =
				option.id === 'agent'
					? state.harness.isRefreshingHarnesses
						? 'Scanning for installed agent harnesses…'
						: 'No available agent harnesses detected. Click Refresh to scan again.'
					: 'Connect an agent harness to load available options.';
			body.appendChild(empty);
		} else {
			let lastSection: string | undefined;
			entries.forEach((entry, index) => {
				if (entry.section && entry.section !== lastSection) {
					lastSection = entry.section;
					const sectionHeader = document.createElement('div');
					sectionHeader.className = 'hk-option-dropdown-section';
					sectionHeader.textContent = entry.section;
					body.appendChild(sectionHeader);
				}

				const row = document.createElement('div');
				row.setAttribute('role', 'option');
				row.tabIndex = 0;
				row.dataset.dropdownIndex = String(index);
				row.setAttribute('aria-selected', String(entry.selected));
				row.className =
					'hk-option-dropdown-item' +
					(index === focusedIndex ? ' is-focused' : '') +
					(entry.disabled ? ' is-disabled' : '');

				const main = document.createElement('span');
				main.className = 'hk-option-dropdown-item-main';

				if (entry.statusDot) {
					const dot = document.createElement('span');
					dot.className = `hk-option-dropdown-dot hk-option-dropdown-dot--${entry.statusDot}`;
					main.appendChild(dot);
				}

				const textCol = document.createElement('span');
				textCol.className = 'hk-option-dropdown-item-text';

				const labelEl = document.createElement('span');
				labelEl.className = 'hk-option-dropdown-item-label';
				labelEl.textContent = entry.label;
				textCol.appendChild(labelEl);

				if (entry.description) {
					const descEl = document.createElement('span');
					descEl.className = 'hk-option-dropdown-item-desc';
					descEl.textContent = entry.description;
					descEl.title = entry.description;
					textCol.appendChild(descEl);
				}

				main.appendChild(textCol);
				row.appendChild(main);

				const meta = document.createElement('span');
				meta.className = 'hk-option-dropdown-item-meta';
				if (entry.action) {
					const action = entry.action;
					const actionBtn = document.createElement('button');
					actionBtn.type = 'button';
					actionBtn.className = 'hk-option-dropdown-action-btn';
					actionBtn.title = action.title;
					actionBtn.setAttribute('aria-label', action.title);
					actionBtn.disabled = action.disabled === true;
					const iconSpan = document.createElement('span');
					iconSpan.className =
						'hk-option-dropdown-action-icon' + (action.spinning ? ' is-spinning' : '');
					iconSpan.innerHTML = state.icons[action.icon] || '';
					actionBtn.appendChild(iconSpan);
					actionBtn.addEventListener('click', (event) => {
						event.stopPropagation();
						action.onClick();
					});
					meta.appendChild(actionBtn);
				}
				if (entry.badge) {
					const badge = document.createElement('span');
					badge.className =
						'hk-option-dropdown-badge' +
						(entry.badgeVariant ? ` hk-option-dropdown-badge--${entry.badgeVariant}` : '');
					badge.textContent = entry.badge;
					meta.appendChild(badge);
				}
				if (entry.selected && state.icons.check) {
					const check = document.createElement('span');
					check.className = 'hk-option-dropdown-check';
					check.innerHTML = state.icons.check;
					meta.appendChild(check);
				}
				row.appendChild(meta);

				row.addEventListener('mouseenter', () => {
					focusedIndex = index;
					updateDropdownFocusVisuals();
				});
				row.addEventListener('click', (event) => {
					event.stopPropagation();
					entry.onSelect();
				});

				body.appendChild(row);
			});
		}

		container.appendChild(body);
		container.classList.remove('is-hidden');
		syncDropdownButtonOpenClasses();
		syncBodyHarnessClasses();
	}

	/** Highlights the currently keyboard-focused dropdown row and keeps it scrolled in view. */
	function updateDropdownFocusVisuals(): void {
		const container = elements.optionDropdownEl;
		if (!container) {
			return;
		}
		const rows = container.querySelectorAll<HTMLElement>('.hk-option-dropdown-item');
		rows.forEach((row, index) => {
			const isFocused = index === focusedIndex;
			row.classList.toggle('is-focused', isFocused);
			if (isFocused) {
				row.scrollIntoView({ block: 'nearest' });
			}
		});
	}

	/** Handles keyboard navigation (`ArrowDown`, `ArrowUp`, `Enter`, `Escape`) while dropdown is open. */
	function handleKeyDown(event: KeyboardEvent): boolean {
		if (!state.openOptionDropdownId) {
			return false;
		}
		if (event.key === 'Escape') {
			event.preventDefault();
			closeDropdown();
			return true;
		}
		if (activeDropdownEntries.length === 0) {
			return false;
		}
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			focusedIndex = (focusedIndex + 1) % activeDropdownEntries.length;
			updateDropdownFocusVisuals();
			return true;
		}
		if (event.key === 'ArrowUp') {
			event.preventDefault();
			focusedIndex =
				(focusedIndex - 1 + activeDropdownEntries.length) % activeDropdownEntries.length;
			updateDropdownFocusVisuals();
			return true;
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			const entry = activeDropdownEntries[focusedIndex];
			if (entry) {
				entry.onSelect();
			}
			return true;
		}
		return false;
	}

	/** Applies a new composer configuration to the placeholder, hint bar, and option slots. */
	function applyConfig(config: PromptInputConfig): void {
		state.config = config;
		if (config.contextDisplayMode) {
			state.contextDisplayMode = config.contextDisplayMode;
			onDisplayModeChange();
		}
		seedOptionValues(config);
		elements.promptInput.placeholder = config.placeholder || UI_TEXT.DEFAULT_PLACEHOLDER;

		if (elements.hintBar && elements.hintTextEl && elements.hintShortcutEl) {
			if (config.headerHint) {
				elements.hintBar.classList.remove('is-hidden');
				elements.hintTextEl.textContent = config.headerHint.text || '';
				elements.hintShortcutEl.textContent = config.headerHint.shortcut || '';
			} else {
				elements.hintBar.classList.add('is-hidden');
			}
		}

		renderAllSlots();
	}

	/** Updates dynamic dropdown labels, status dot, and hint telemetry from `syncHarnessState`. */
	function applyHarnessState(snapshot: HarnessStateSnapshot): void {
		state.harness = snapshot;
		if (snapshot.activeHarnessId) {
			state.optionValues.agent = snapshot.activeHarnessId;
		} else {
			delete state.optionValues.agent;
		}
		if (snapshot.currentModeId) {
			state.optionValues.default = snapshot.currentModeId;
		} else {
			delete state.optionValues.default;
		}
		if (snapshot.currentModelId) {
			state.optionValues.efficiency = snapshot.currentModelId;
		} else {
			delete state.optionValues.efficiency;
		}
		if (snapshot.currentEffortId) {
			state.optionValues.effort = snapshot.currentEffortId;
		} else {
			delete state.optionValues.effort;
		}

		if (elements.hintStatusDotEl) {
			elements.hintStatusDotEl.className = `hk-status-dot hk-status-dot--${snapshot.connectionState}`;
		}
		if (elements.hintBar && elements.hintTextEl) {
			elements.hintBar.classList.remove('is-hidden');
			elements.hintTextEl.textContent = formatConnectionStatus(snapshot);
			renderQueuedSwitchChip(snapshot);
		}
		if (elements.contextMeterEl && elements.contextMeterFillEl && elements.contextMeterLabelEl) {
			if (snapshot.contextWindow && snapshot.contextWindow.size > 0) {
				const ratio = Math.min(1, Math.max(0, snapshot.contextWindow.used / snapshot.contextWindow.size));
				const pct = Math.round(ratio * 100);
				const usedK = Math.round(snapshot.contextWindow.used / 1000);
				const sizeK = Math.round(snapshot.contextWindow.size / 1000);
				elements.contextMeterEl.classList.remove('is-hidden', 'is-warning', 'is-danger');
				if (ratio >= 0.9) {
					elements.contextMeterEl.classList.add('is-danger');
				} else if (ratio >= 0.75) {
					elements.contextMeterEl.classList.add('is-warning');
				}
				elements.contextMeterFillEl.style.width = `${pct}%`;
				elements.contextMeterLabelEl.textContent = `${usedK}k / ${sizeK}k`;
				elements.contextMeterEl.title = `Context window: ${pct}% (${snapshot.contextWindow.used.toLocaleString()} / ${snapshot.contextWindow.size.toLocaleString()} tokens)`;
				elements.compactTriggerBtn?.classList.toggle('is-hidden', ratio < 0.75);
				elements.hintShortcutEl?.classList.add('is-hidden');
			} else {
				elements.contextMeterEl.classList.add('is-hidden');
				elements.compactTriggerBtn?.classList.add('is-hidden');
				elements.hintShortcutEl?.classList.remove('is-hidden');
				if (elements.hintShortcutEl && state.config.headerHint?.shortcut) {
					elements.hintShortcutEl.textContent = state.config.headerHint.shortcut;
				}
			}
		} else if (elements.hintShortcutEl) {
			if (snapshot.contextWindow && snapshot.contextWindow.size > 0) {
				const usedK = Math.round(snapshot.contextWindow.used / 1000);
				const sizeK = Math.round(snapshot.contextWindow.size / 1000);
				elements.hintShortcutEl.textContent = `${usedK}k / ${sizeK}k`;
			} else if (state.config.headerHint?.shortcut) {
				elements.hintShortcutEl.textContent = state.config.headerHint.shortcut;
			}
		}

		renderAllSlots();
		syncBodyHarnessClasses();

		if (
			!isHarnessReady() &&
			(state.openOptionDropdownId === 'efficiency' || state.openOptionDropdownId === 'effort')
		) {
			closeDropdown();
			return;
		}

		// Refresh open dropdown contents in place if one is currently visible.
		if (state.openOptionDropdownId) {
			const openOption = findOptionById(state.openOptionDropdownId);
			if (openOption) {
				openDropdown(openOption);
			}
		}
	}

	/** Renders or removes the inline queued mid-turn switch chip inside `#hint-bar`. */
	function renderQueuedSwitchChip(snapshot: HarnessStateSnapshot): void {
		const hintBar = elements.hintBar;
		if (!hintBar) {
			return;
		}
		hintBar.querySelector('.hk-queued-switch-chip')?.remove();
		const queued = snapshot.queuedSwitch;
		if (!queued || (!queued.harnessId && !queued.modelId)) {
			return;
		}

		const chip = document.createElement('div');
		chip.className = 'hk-queued-switch-chip';

		const label = document.createElement('span');
		label.className = 'hk-queued-switch-label';
		const targetText =
			queued.harnessDisplayName ??
			queued.harnessId ??
			queued.modelLabel ??
			queued.modelId ??
			'Next';
		label.textContent = `Next: ${targetText}`;
		label.title = `Queued switch to ${targetText} after this turn finishes`;
		chip.appendChild(label);

		const nowBtn = document.createElement('button');
		nowBtn.type = 'button';
		nowBtn.className = 'hk-queued-switch-now-btn';
		nowBtn.textContent = 'Switch Now';
		nowBtn.title = 'Stop current response and switch immediately';
		nowBtn.addEventListener('click', (event) => {
			event.stopPropagation();
			if (queued.harnessId) {
				vscode.postMessage({
					type: 'selectHarness',
					conversationId: state.activeConversationId ?? undefined,
					harnessId: queued.harnessId,
					forceCancelActiveTurn: true,
				});
			} else if (queued.modelId) {
				vscode.postMessage({
					type: 'setHarnessOption',
					conversationId: state.activeConversationId ?? undefined,
					key: 'model',
					value: queued.modelId,
					forceCancelActiveTurn: true,
				});
			}
		});
		chip.appendChild(nowBtn);

		const cancelBtn = document.createElement('button');
		cancelBtn.type = 'button';
		cancelBtn.className = 'hk-queued-switch-cancel-btn';
		cancelBtn.textContent = '×';
		cancelBtn.title = 'Cancel queued switch';
		cancelBtn.setAttribute('aria-label', 'Cancel queued switch');
		cancelBtn.addEventListener('click', (event) => {
			event.stopPropagation();
			vscode.postMessage({
				type: 'cancelQueuedSwitch',
				conversationId: state.activeConversationId ?? undefined,
			});
		});
		chip.appendChild(cancelBtn);

		hintBar.appendChild(chip);
	}

	/** Handles delegated clicks on composer option buttons, opening floating dropdowns or toggling pills. */
	function handleOptionClick(event: MouseEvent): void {
		const target = event.target;
		if (!(target instanceof Element)) {
			return;
		}
		const button = target.closest<HTMLButtonElement>('button[data-option-id]');
		if (!button || !button.dataset.optionId || button.disabled) {
			return;
		}
		const optionId = button.dataset.optionId;
		if (optionId === 'add') {
			closeDropdown();
			vscode.postMessage({ type: 'openAddContextPicker' });
			return;
		}

		const option = findOptionById(optionId);
		if (!option) {
			return;
		}

		if (option.variant === 'dropdown') {
			event.stopPropagation();
			if (state.openOptionDropdownId === optionId) {
				closeDropdown();
			} else {
				openDropdown(option);
			}
			return;
		}

		closeDropdown();

		let nextValue: PromptOptionValue | undefined = state.optionValues[optionId];
		if (typeof option.value === 'boolean') {
			nextValue = !(state.optionValues[optionId] === true);
			state.optionValues[optionId] = nextValue;
			button.classList.toggle('is-active', nextValue);
		}

		vscode.postMessage({
			type: 'optionAction',
			optionId,
			value: nextValue,
		});
	}

	seedOptionValues(state.config);
	syncBodyHarnessClasses();
	elements.promptForm.addEventListener('click', handleOptionClick);
	elements.compactTriggerBtn?.addEventListener('click', () => {
		if (state.harness.activeTurn) {
			return;
		}
		vscode.postMessage({
			type: 'sendMessage',
			text: '/compact',
			selectedOptions: { ...state.optionValues },
		});
		window.dispatchEvent(new CustomEvent('hk-prompt-message-sent'));
	});
	document.addEventListener('click', (event: MouseEvent) => {
		if (!state.openOptionDropdownId) {
			return;
		}
		const target = event.target;
		if (
			target instanceof Node &&
			(elements.optionDropdownEl?.contains(target) ||
				(target instanceof Element && target.closest('button[data-variant="dropdown"]')))
		) {
			return;
		}
		closeDropdown();
	});

	return {
		applyConfig,
		applyHarnessState,
		closeDropdown,
		handleKeyDown,
	};
}
