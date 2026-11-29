/**
 * Speculation rules, inlined into <head> by Layout.astro as `<script type="speculationrules">`.
 * Chromium browsers prerender a catalogue or industry page (its HTML, scripts and pictures) when
 * the visitor hovers or presses its link, so the click shows a page that is already built.
 * Browsers without speculation rules ignore the script and keep Astro's hover prefetch.
 * The Markdown page copies are never prerendered.
 */
export const SPECULATION_RULES = {
	prerender: [
		{
			where: {
				and: [
					{
						or: [
							{ href_matches: "/*/catalogue/equipment/*" },
							{ href_matches: "/*/catalogue/industry/*" },
						],
					},
					{ not: { href_matches: "/*.md" } },
				],
			},
			eagerness: "moderate",
		},
	],
} as const;

export const speculationRulesJson = JSON.stringify(SPECULATION_RULES);
