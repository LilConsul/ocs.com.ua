import { expect, test } from "@playwright/test";

// Third-party analytics is irrelevant here and needs the network
test.beforeEach(async ({ page }) => {
	await page.route(/\/\/a\.plerdy\.com\//, (route) => route.abort());
});

test.describe("pictures below the first screen", () => {
	test("are lazy in the HTML, so the first screen loads alone", async ({ request }) => {
		const html = await (await request.get("/ua/")).text();
		const lazy = html.match(/<img[^>]*loading="lazy"[^>]*>/g) ?? [];
		expect(lazy.length).toBeGreaterThan(10);
		for (const tag of lazy) expect(tag).toContain('fetchpriority="low"');
	});

	test("all load after the page has loaded, without a scroll", async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 1000 });
		await page.goto("/ua/", { waitUntil: "load" });
		await expect
			.poll(
				() =>
					page
						.locator("img")
						.evaluateAll(
							(imgs) =>
								(imgs as HTMLImageElement[]).filter(
									(img) => img.loading === "lazy" || !img.complete || img.naturalWidth === 0
								).length
						),
				{ timeout: 20_000 }
			)
			.toBe(0);
		expect(await page.evaluate(() => window.scrollY)).toBe(0);
	});
});
