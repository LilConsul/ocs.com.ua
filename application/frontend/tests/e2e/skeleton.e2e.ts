import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";

// Third-party analytics is irrelevant here and needs the network
test.beforeEach(async ({ page }) => {
	await page.route(/\/\/a\.plerdy\.com\//, (route) => route.abort());
});

const CATEGORY = "/ua/catalogue/equipment/checkweigher/";
/** Image wrapper of the first product card on a category page */
const firstCardWrapper = (page: Page) => page.locator("[data-product-item] .skeleton").first();
/** What an unset background or a hidden alt text computes to */
const TRANSPARENT = "rgba(0, 0, 0, 0)";

/**
 * Holds back the requests that match `pattern` (and `only` accepts, or all of them) until the
 * returned `release()` is called, so a skeleton can be checked without racing a timer. Routing
 * also turns off the HTTP cache, so the files are fetched again.
 */
function holdRequests(
	page: Page,
	pattern: string,
	only: (url: string) => boolean = () => true
): () => void {
	let release!: () => void;
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});
	void page.route(pattern, async (route) => {
		if (only(route.request().url())) await released;
		// The page may be gone by the time a held request is released
		await route.continue().catch(() => undefined);
	});
	return release;
}

/** Holds back the processed pictures that `only` accepts (all of them by default) */
const holdImages = (page: Page, only?: (url: string) => boolean) =>
	holdRequests(page, "**/_astro/*.webp", only);

/**
 * Waits until every stylesheet the page links has loaded. The browser paints nothing before
 * that, but a test reading computed styles right after `waitUntil: "commit"` can: on a remote
 * site the CSS arrives after the HTML, and an unstyled picture reports opacity 1.
 */
const stylesheetsLoaded = (page: Page) =>
	page.waitForFunction(() =>
		[...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].every(
			(link) => link.sheet !== null
		)
	);

const animationOf = (el: Locator) => el.evaluate((node) => getComputedStyle(node).animationName);
const opacityOf = (el: Locator) => el.evaluate((node) => Number(getComputedStyle(node).opacity));
const colorOf = (el: Locator) => el.evaluate((node) => getComputedStyle(node).color);
const backgroundOf = (el: Locator) => el.evaluate((node) => getComputedStyle(node).backgroundColor);

/** Opacity of every skeleton image on the page */
const skeletonImageOpacities = (page: Page) =>
	page
		.locator(".skeleton img")
		.evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).opacity)));

/**
 * The URLs of the first card's picture (its src and every srcset file), read in a separate
 * context with scripts off, so nothing is cached for the page under test. Holding back only these
 * keeps the page's other pictures loading normally: delaying every image can tie up the browser's
 * connections (seen in Firefox).
 */
async function firstCardImageUrls(browser: Browser): Promise<string[]> {
	const probe = await browser.newContext({ javaScriptEnabled: false });
	const probePage = await probe.newPage();
	await probePage.route("**/*.webp", (route) => route.abort());
	await probePage.goto(CATEGORY, { waitUntil: "domcontentloaded" });
	const urls = await firstCardWrapper(probePage)
		.locator("img")
		.evaluate((img) => {
			const image = img as HTMLImageElement;
			const fromSet = image.srcset.split(",").map((part) => part.trim().split(/\s+/)[0]);
			const src = image.getAttribute("src") ?? "";
			return [src, ...fromSet].map((url) => new URL(url, location.href).pathname);
		});
	await probe.close();
	return urls;
}

/**
 * While loading: a gray block behind the picture, the picture itself not hidden (it paints as its
 * bytes arrive, which keeps the largest element of the first screen visible), and its alt text
 * invisible.
 */
async function expectLoadingState(wrapper: Locator) {
	const img = wrapper.locator("img");
	await expect(wrapper).not.toHaveAttribute("data-loaded", /.*/);
	expect(await backgroundOf(wrapper)).not.toBe(TRANSPARENT);
	expect(await opacityOf(img)).toBe(1);
	expect(await colorOf(img)).toBe(TRANSPARENT);
}

/** Once loaded: no pulse, the box has its own background back and the alt text its color */
async function expectLoadedState(wrapper: Locator, timeout = 10_000) {
	const img = wrapper.locator("img");
	await expect(wrapper).toHaveAttribute("data-loaded", "", { timeout });
	await expect.poll(() => colorOf(img)).not.toBe(TRANSPARENT);
	expect(await opacityOf(img)).toBe(1);
	expect(await animationOf(wrapper)).toBe("none");
}

test.describe("image skeletons", () => {
	test("pulse while the picture loads, then show it", async ({ page, browser }) => {
		const urls = await firstCardImageUrls(browser);
		const releaseImages = holdImages(page, (url) => urls.includes(new URL(url).pathname));
		await page.goto(CATEGORY, { waitUntil: "domcontentloaded" });
		await expect(page.locator("html")).toHaveClass(/skeleton-on/);
		await stylesheetsLoaded(page);

		const wrapper = firstCardWrapper(page);
		await expect(wrapper).toHaveClass(/\bskeleton\b/);
		await expectLoadingState(wrapper);
		expect(await animationOf(wrapper)).not.toBe("none");

		releaseImages();
		await expectLoadedState(wrapper);
	});

	test("a picture that fails to load ends its skeleton", async ({ page, browser }) => {
		const urls = await firstCardImageUrls(browser);
		await page.route("**/_astro/*.webp", (route) =>
			urls.includes(new URL(route.request().url()).pathname) ? route.abort() : route.continue()
		);
		await page.goto(CATEGORY, { waitUntil: "domcontentloaded" });
		const wrapper = firstCardWrapper(page);
		await expect(wrapper).toHaveAttribute("data-loaded", "", { timeout: 10_000 });
		expect(await animationOf(wrapper)).toBe("none");
	});

	test("a cached picture shows no pulse", async ({ page }) => {
		await page.goto(CATEGORY, { waitUntil: "load" });
		await expect(firstCardWrapper(page)).toHaveAttribute("data-loaded", "");

		// Second visit: the picture comes from the cache, so it is marked loaded right away
		await page.goto(CATEGORY, { waitUntil: "domcontentloaded" });
		await expectLoadedState(firstCardWrapper(page), 2_000);
	});

	test("the skeleton stays up while the page scripts have not arrived", async ({
		page,
		browser,
	}) => {
		// The page scripts are held back and so is the picture. The skeleton must show anyway (it
		// does not wait for the bundle), keep showing once the scripts have run, and end only when
		// the picture loads.
		const urls = await firstCardImageUrls(browser);
		const releaseScripts = holdRequests(page, "**/_astro/*.js");
		const releaseImages = holdImages(page, (url) => urls.includes(new URL(url).pathname));
		// Deferred scripts hold up domcontentloaded, so only wait for the page to start
		await page.goto(CATEGORY, { waitUntil: "commit" });

		const wrapper = firstCardWrapper(page);
		await expect(page.locator("html")).toHaveClass(/skeleton-on/);
		await stylesheetsLoaded(page);
		await expectLoadingState(wrapper);

		// domcontentloaded waits for the deferred scripts, so after it they have run
		releaseScripts();
		await page.waitForLoadState("domcontentloaded");
		await expectLoadingState(wrapper);

		releaseImages();
		await expectLoadedState(wrapper, 15_000);
	});

	test("reduced motion: the gray block stays but does not pulse", async ({ page, browser }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		const urls = await firstCardImageUrls(browser);
		const releaseImages = holdImages(page, (url) => urls.includes(new URL(url).pathname));
		await page.goto(CATEGORY, { waitUntil: "domcontentloaded" });
		await expect(page.locator("html")).toHaveClass(/skeleton-on/);
		await stylesheetsLoaded(page);

		const wrapper = firstCardWrapper(page);
		await expectLoadingState(wrapper);
		expect(await animationOf(wrapper)).toBe("none");

		releaseImages();
		await expectLoadedState(wrapper);
	});

	/**
	 * Scrolls every skeleton into view and checks that none is left hidden: each one whose
	 * picture has loaded gets `data-loaded`, its picture is at full opacity and its alt text has
	 * its color back.
	 */
	async function expectNothingStuck(page: Page, path: string) {
		await page.goto(path, { waitUntil: "load" });
		const wrappers = page.locator(".skeleton");
		const count = await wrappers.count();
		expect(count).toBeGreaterThan(0);
		// Scroll down the page in steps so every picture comes into view. The marquee logos keep
		// moving, so Playwright's own scroll-into-view (which waits for a stable
		// element) cannot be used.
		const height = await page.evaluate(() => document.documentElement.scrollHeight);
		for (let y = 0; y < height; y += 600) {
			await page.evaluate((top) => window.scrollTo(0, top), y);
			await page.waitForTimeout(100);
		}
		// Every picture that finished (or failed) loading must be marked and visible
		await expect
			.poll(
				() =>
					page.locator(".skeleton").evaluateAll(
						(els) =>
							els
								.map((el) => ({
									el,
									img: el.querySelector("img:not([hidden])") as HTMLImageElement,
								}))
								.filter(({ img }) => img?.complete)
								.filter(
									({ el, img }) =>
										!el.hasAttribute("data-loaded") ||
										Number(getComputedStyle(img).opacity) !== 1 ||
										getComputedStyle(img).color === "rgba(0, 0, 0, 0)"
								).length
					),
				{ timeout: 10_000 }
			)
			.toBe(0);
		const loaded = await page.locator(".skeleton[data-loaded]").count();
		expect(loaded).toBeGreaterThan(0);
	}

	for (const lang of ["ua", "en"]) {
		test(`home (${lang}): no picture stays hidden after it loads`, async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 1000 });
			await expectNothingStuck(page, `/${lang}/`);
		});
	}

	test("product page: no picture stays hidden after it loads", async ({ page }) => {
		await page.goto(CATEGORY);
		const href = await page.locator("a[data-product-item]").first().getAttribute("href");
		if (!href) throw new Error("no product link");
		await expectNothingStuck(page, href);
	});
});

test.describe("no JavaScript", () => {
	test.use({ javaScriptEnabled: false });

	test("pictures are visible with no skeleton", async ({ page }) => {
		await page.goto(CATEGORY);
		const opacities = await skeletonImageOpacities(page);
		expect(opacities.length).toBeGreaterThan(0);
		expect(opacities.every((o) => o === 1)).toBe(true);
		expect(await animationOf(firstCardWrapper(page))).toBe("none");
		expect(await colorOf(firstCardWrapper(page).locator("img"))).not.toBe(TRANSPARENT);
	});
});
