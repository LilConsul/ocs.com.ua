import { type CDPSession, expect, type Page, test } from "@playwright/test";
import { SPECULATION_RULES } from "../../src/lib/speculation-rules";

test.skip(({ browserName }) => browserName !== "chromium", "speculation rules are Chromium only");

/*
 * A browser driven through DevTools never finishes a prerender (Chromium reports
 * "PrerenderingDisabledByDevTools"), so these tests cannot check `activationStart` on the page
 * that opens. They check what the site controls instead: Chromium's own preload events show
 * that hovering a catalogue link starts a prerender of exactly that page, and that nothing
 * starts without a hover.
 */

const PLERDY = /\/\/a\.plerdy\.com\//;
const CATALOGUE = "/ua/catalogue/equipment/checkweigher/";

/** URLs Chromium has tried to prerender on this page, as its preload events report them */
async function prerenderAttempts(page: Page): Promise<string[]> {
	const cdp: CDPSession = await page.context().newCDPSession(page);
	const urls: string[] = [];
	cdp.on("Preload.prerenderStatusUpdated", (event) => urls.push(new URL(event.key.url).pathname));
	await cdp.send("Preload.enable");
	return urls;
}

async function openHome(page: Page) {
	await page.setViewportSize({ width: 1440, height: 1000 });
	await page.goto("/ua/", { waitUntil: "domcontentloaded" });
}

/** "moderate" eagerness starts after a 200 ms hover */
const HOVER_WAIT = 1000;

test.describe("catalogue prerender", () => {
	test("the page carries the rules", async ({ page }) => {
		await page.goto("/ua/");
		const text = await page.locator('script[type="speculationrules"]').textContent();
		expect(JSON.parse(text ?? "")).toEqual(SPECULATION_RULES);
	});

	test("hovering a catalogue link starts a prerender of that page", async ({ page }) => {
		const attempts = await prerenderAttempts(page);
		await openHome(page);
		await page.waitForTimeout(HOVER_WAIT);
		expect(attempts).toEqual([]);

		await page.locator(`header a[href="${CATALOGUE}"]`).first().hover();
		await expect.poll(() => attempts).toContain(CATALOGUE);
	});

	test("hovering another link starts no prerender", async ({ page }) => {
		const attempts = await prerenderAttempts(page);
		await openHome(page);
		await page.locator('header a[href="/ua/about/"]').first().hover();
		await page.waitForTimeout(HOVER_WAIT);
		expect(attempts).toEqual([]);
	});

	// Smoke check only: no prerendered page runs under DevTools (see the top of this file), so this
	// cannot catch a prerender loading Plerdy. tests/config/plerdy.test.ts pins what prevents that:
	// Plerdy starts on trusted input only, never on a lifecycle event a prerendered page receives.
	test("smoke: hovering a catalogue link loads Plerdy at most once", async ({ page }) => {
		let plerdy = 0;
		await page.context().route(PLERDY, (route) => {
			plerdy += 1;
			return route.abort();
		});
		await openHome(page);
		await page.locator(`header a[href="${CATALOGUE}"]`).first().hover();
		await page.waitForTimeout(HOVER_WAIT);
		// The hover is a real input, so the home page itself may load Plerdy once; a prerendered
		// page must not add a second load
		expect(plerdy).toBeLessThanOrEqual(1);
	});
});
