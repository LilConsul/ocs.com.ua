import { describe, expect, it } from "bun:test";
import { SPECULATION_RULES, speculationRulesJson } from "@/lib/speculation-rules";

describe("speculation rules", () => {
	it("prerender catalogue and industry links on hover, never .md copies", () => {
		expect(SPECULATION_RULES).toEqual({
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
		});
	});

	it("serialise to the same rules", () => {
		expect(JSON.parse(speculationRulesJson)).toEqual(SPECULATION_RULES);
	});
});
