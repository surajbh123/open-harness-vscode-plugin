export const PROMPT_INPUT_ICONS: Readonly<Record<string, string>> = {
	plus: '<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M8 3.25v9.5M3.25 8h9.5"/></svg>',
	code: '<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 4.5 2.5 8l3 3.5M10.5 4.5 13.5 8l-3 3.5M8.8 3.5l-1.6 9"/></svg>',
	monitor: '<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.75" width="12" height="8.25" rx="1.5"/><path d="M6 13.25h4M8 11v2.25"/></svg>',
	shield: '<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.25 13 4.2v3.6c0 2.95-2.05 5.15-5 5.95-2.95-.8-5-3-5-5.95V4.2L8 2.25Z"/></svg>',
	bolt: '<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 1.75 3.75 9h4.25L7 14.25 12.25 7H8l1-5.25Z"/></svg>',
	sliders: '<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M4 2.5v11M8 2.5v11M12 2.5v11M2.75 5.25h2.5M6.75 10.25h2.5M10.75 6.75h2.5"/></svg>',
	mic: '<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="5.75" y="2" width="4.5" height="7.5" rx="2.25"/><path d="M3.5 7.75a4.5 4.5 0 0 0 9 0M8 12.25V14"/></svg>',
	chevron: '<svg class="hk-icon hk-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m4.5 6.25 3.5 3.5 3.5-3.5"/></svg>',
	'arrow-up': '<svg class="hk-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 12.75V3.5M4.25 7.25 8 3.5l3.75 3.75"/></svg>',
};

/** Returns inline SVG markup for a registered prompt composer icon key, or an empty string if unknown. */
export function getPromptInputIconSvg(icon?: string): string {
	if (!icon) {
		return '';
	}
	return PROMPT_INPUT_ICONS[icon] ?? '';
}
