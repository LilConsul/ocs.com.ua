import { describe, expect, it } from "bun:test";
import legacy from "@/data/legacy-redirects.json";
import { legacyRedirectRules } from "../../scripts/seo-build.mjs";

// Whether each target page still exists is reported by `bun run check:content`: an editor can
// delete a product or article in the CMS, and that must not fail the tests.
const { redirects } = legacy as { redirects: { from: string; to: string; review?: string }[] };

describe("old WordPress redirects", () => {
	it("list each old address once", () => {
		const froms = redirects.map((r) => r.from);
		expect(new Set(froms).size).toBe(froms.length);
	});

	it("never touch the new site's own paths or the root", () => {
		for (const { from } of redirects) {
			expect(from).toMatch(/^\/.+\/$/);
			expect(from).not.toMatch(/^\/(en|ua|admin|api|_astro|assets)\//);
		}
	});

	it("become one exact RedirectMatch rule each, with or without the trailing slash", () => {
		const rules = legacyRedirectRules([
			{ from: "/hc-a/", to: "/ua/catalogue/equipment/checkweigher/hc-a/" },
			{ from: "/model-sc.v/", to: "/ua/" },
		]);
		expect(rules).toContain(
			"RedirectMatch 301 ^/hc-a/?$ /ua/catalogue/equipment/checkweigher/hc-a/"
		);
		// A dot in an old address is escaped, so it matches only a literal dot
		expect(rules).toContain(String.raw`RedirectMatch 301 ^/model-sc\.v/?$ /ua/`);
	});
});
