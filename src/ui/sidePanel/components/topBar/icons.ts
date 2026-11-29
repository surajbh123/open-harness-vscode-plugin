export const TOP_BAR_ICONS: Readonly<Record<string, string>> = {
	plus: '<svg class="hk-topbar-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M8 3v10M3 8h10"/></svg>',
	chat: '<svg class="hk-topbar-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4A1.5 1.5 0 0 1 4 2.5h8A1.5 1.5 0 0 1 13.5 4v5.25A1.5 1.5 0 0 1 12 10.75H7l-2.5 2.5v-2.5H4a1.5 1.5 0 0 1-1.5-1.5V4Z"/></svg>',
	history: '<svg class="hk-topbar-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.1 6.2A5.25 5.25 0 1 1 3.75 11.1"/><path d="M2.5 3.5v3h3"/><path d="M8 5.25V8l2 1.25"/></svg>',
	bookmark: '<svg class="hk-topbar-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.25 2.5h7.5a.75.75 0 0 1 .75.75v10.25L8 10.6 3.5 13.5V3.25a.75.75 0 0 1 .75-.75Z"/></svg>',
	cloud: '<svg class="hk-topbar-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.25h7.25a2.75 2.75 0 0 0 .35-5.48A4 4 0 0 0 4.35 5.9 2.65 2.65 0 0 0 4.5 12.25Z"/></svg>',
	more: '<svg class="hk-topbar-icon" viewBox="0 0 16 16" fill="currentColor"><circle cx="3.5" cy="8" r="1.25"/><circle cx="8" cy="8" r="1.25"/><circle cx="12.5" cy="8" r="1.25"/></svg>',
};

/** Returns inline SVG markup for a registered top bar icon key or raw inline `<svg>` markup. */
export function getTopBarIconSvg(icon?: string): string {
	if (!icon) {
		return '';
	}
	const trimmed = icon.trim();
	if (trimmed.startsWith('<svg')) {
		return trimmed;
	}
	return TOP_BAR_ICONS[trimmed] ?? '';
}
