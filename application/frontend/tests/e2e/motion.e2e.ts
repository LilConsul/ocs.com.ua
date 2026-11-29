import { expect, type Locator, type Page, test } from "@playwright/test";

// The page loads Plerdy analytics from a third-party host. It is irrelevant to motion, needs the
// network and adds main-thread work that can push the runtime past the 3 s failsafe, so the tests
// never load it.
test.beforeEach(async ({ page }) => {
	await page.route(/\/\/a\.plerdy\.com\//, (route) => route.abort());
});

const HOME = "/ua/";
const CATEGORY = "/ua/catalogue/equipment/checkweigher/";

/**
 * Cancels the head script's 3 s failsafe as soon as it is armed, so `html.motion-on` stays on
 * however long the runtime takes. On a busy CI runner (cold WebKit, parallel workers) the runtime
 * can arrive after 3 s; the failsafe then shows everything unanimated, which is correct for users
 * but leaves nothing for a test of the live runtime to check. The failsafe has its own test.
 */
const holdFailsafe = (page: Page) =>
	page.addInitScript(() => {
		Object.defineProperty(window, "__motionFailsafe", {
			configurable: true,
			get: () => undefined,
			set: (id: number) => window.clearTimeout(id),
		});
	});

const opacityOf = (page: Page, selector: string) =>
	page
		.locator(selector)
		.first()
		.evaluate((el) => Number(getComputedStyle(el).opacity));

/** The last .reveal on the page, which is below the fold on a desktop viewport */
const lastReveal = (page: Page) => page.locator(".reveal").last();

test.describe("scroll reveals", () => {
	test("hide until scrolled into view, then play once and stay visible", async ({ page }) => {
		await holdFailsafe(page);
		await page.goto(HOME, { waitUntil: "domcontentloaded" });
		await expect(page.locator("html")).toHaveClass(/motion-on/);

		const target = lastReveal(page);
		await expect(target).not.toHaveAttribute("data-revealed", /.*/);
		expect(await target.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(0);

		await target.scrollIntoViewIfNeeded();
		await expect(target).toHaveAttribute("data-revealed", "");
		await expect.poll(() => target.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);

		// Hands control back to the stylesheet so hover transforms keep working
		await expect.poll(() => target.evaluate((el) => (el as HTMLElement).style.transform)).toBe("");

		// Scrolling away and back does not replay or re-hide it
		await page.evaluate(() => window.scrollTo(0, 0));
		await target.scrollIntoViewIfNeeded();
		expect(await target.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);
	});

	test("stagger: later --i items start later than earlier ones", async ({ page }) => {
		await page.goto(HOME);
		const items = page.locator('.reveal[style*="--i:"]');
		const count = await items.count();
		test.skip(count < 3, "needs a staggered group");

		await items.first().scrollIntoViewIfNeeded();
		const first = await items
			.nth(0)
			.evaluate((el) => el.getAnimations().map((a) => a.effect?.getTiming().delay ?? 0));
		const third = await items
			.nth(2)
			.evaluate((el) => el.getAnimations().map((a) => a.effect?.getTiming().delay ?? 0));
		if (first.length && third.length) expect(third[0]).toBeGreaterThan(first[0]);
	});

	test("reduced motion: nothing is hidden or animated", async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.goto(HOME);
		await expect(page.locator("html")).not.toHaveClass(/motion-on/);
		const opacities = await page
			.locator(".reveal, .reveal-slide, .reveal-glow")
			.evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).opacity)));
		expect(opacities.length).toBeGreaterThan(0);
		expect(opacities.every((o) => o === 1)).toBe(true);
	});

	test("failsafe: if the runtime never loads, content shows after 3 seconds", async ({ page }) => {
		// Record that the class was set at some point, so a slow page load cannot race the timer.
		// The init script runs before <html> exists, so spy on classList.add instead of observing.
		await page.addInitScript(() => {
			const add = DOMTokenList.prototype.add;
			DOMTokenList.prototype.add = function (...tokens: string[]) {
				if (tokens.includes("motion-on")) {
					(window as unknown as { __sawMotionOn: boolean }).__sawMotionOn = true;
				}
				return add.apply(this, tokens);
			};
		});
		await page.route("**/_astro/**/*.js", (route) => route.abort());
		await page.goto(HOME);
		await expect(page.locator("html")).not.toHaveClass(/motion-on/, { timeout: 10_000 });
		expect(
			await page.evaluate(() => (window as unknown as { __sawMotionOn?: boolean }).__sawMotionOn)
		).toBe(true);
		expect(await opacityOf(page, ".reveal")).toBe(1);
	});

	test("catalogue search: swapped-in cards are revealed too", async ({ page }) => {
		await holdFailsafe(page);
		await page.goto(CATEGORY);
		await expect(page.locator("html")).toHaveClass(/motion-on/);
		const word = await page.evaluate(() => {
			const template = document.querySelector<HTMLTemplateElement>("template[data-product-cards]");
			const card = template?.content.querySelector<HTMLElement>("[data-product-item]");
			return card?.dataset.productText?.split(/\s+/)[0] ?? "";
		});
		test.skip(!word, "no product cards on this page");

		await page.locator("[data-product-search-input]").fill(word);
		const card = page.locator("[data-product-item]").first();
		await card.scrollIntoViewIfNeeded();
		await expect(card).toHaveAttribute("data-revealed", "");
		await expect.poll(() => card.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);
	});
});

test.describe("no JavaScript", () => {
	test.use({ javaScriptEnabled: false });

	test("every reveal element is visible", async ({ page }) => {
		await page.goto(HOME);
		const opacities = await page
			.locator(".reveal, .reveal-slide, .reveal-glow, .reveal-heading")
			.evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).opacity)));
		expect(opacities.length).toBeGreaterThan(0);
		expect(opacities.every((o) => o === 1)).toBe(true);
	});
});

test.describe("section headings", () => {
	test("hide until scrolled into view, then rise in after the eyebrow", async ({ page }) => {
		await holdFailsafe(page);
		await page.goto(HOME);
		const heading = page.locator("#partners-heading");
		await expect(heading).toHaveClass(/reveal-heading/);
		await expect(heading).not.toHaveAttribute("data-revealed", /.*/);
		expect(await opacityOf(page, "#partners-heading")).toBe(0);

		await heading.scrollIntoViewIfNeeded();
		await expect(heading).toHaveAttribute("data-revealed", "");
		await expect.poll(() => opacityOf(page, "#partners-heading")).toBe(1);
		await expect.poll(() => heading.evaluate((el) => (el as HTMLElement).style.transform)).toBe("");
	});

	test("reduced motion: headings are visible straight away", async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.goto(HOME);
		expect(await opacityOf(page, "#partners-heading")).toBe(1);
	});
});

test.describe("page transitions", () => {
	/** Records, per navigation, whether the browser started a view transition (`pageswap`) */
	const recordTransitions = (page: Page) =>
		page.addInitScript(() => {
			addEventListener("pageswap", (event) => {
				const swap = event as Event & { viewTransition?: unknown };
				sessionStorage.setItem("vt", swap.viewTransition ? "1" : "0");
			});
		});
	const supportsPageSwap = (page: Page) => page.evaluate(() => "PageSwapEvent" in window);

	test("the header is a named transition layer", async ({ page }) => {
		await page.goto(HOME);
		const name = await page
			.locator("#main-header")
			.evaluate((el) => getComputedStyle(el).getPropertyValue("view-transition-name"));
		// Browsers without view-transition support report an empty string
		test.skip(name === "", "view transitions not supported in this browser");
		expect(name).toBe("site-header");
	});

	test("navigation still works and lands on the new page", async ({ page }) => {
		await page.goto(HOME);
		await page.locator('#main-header nav a[href$="/wiki/"]').click();
		await expect(page).toHaveURL(/\/ua\/wiki/);
		await expect(page.locator("h1").first()).toBeVisible();
	});

	test("a link click starts a view transition", async ({ page }) => {
		await recordTransitions(page);
		await page.goto(HOME);
		test.skip(!(await supportsPageSwap(page)), "cross-document view transitions unsupported");
		await page.locator('#main-header nav a[href$="/wiki/"]').click();
		await expect(page).toHaveURL(/\/ua\/wiki/);
		expect(await page.evaluate(() => sessionStorage.getItem("vt"))).toBe("1");
	});

	test("reduced motion: a link click starts no view transition", async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await recordTransitions(page);
		await page.goto(HOME);
		test.skip(!(await supportsPageSwap(page)), "cross-document view transitions unsupported");
		await page.locator('#main-header nav a[href$="/wiki/"]').click();
		await expect(page).toHaveURL(/\/ua\/wiki/);
		expect(await page.evaluate(() => sessionStorage.getItem("vt"))).toBe("0");
	});
});

test.describe("button press state", () => {
	const primary = (page: Page) => page.locator("main a.btn-primary").first();

	test("primary call-to-action scales down while pressed", async ({ page }) => {
		await page.goto(HOME);
		const button = primary(page);
		await button.scrollIntoViewIfNeeded();
		const box = await button.boundingBox();
		if (!box) throw new Error("button has no box");

		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		await expect
			.poll(() => button.evaluate((el) => parseFloat(getComputedStyle(el).scale)))
			.toBeCloseTo(0.97, 2);
		await page.mouse.up();
	});

	test("reduced motion: no press scale", async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.goto(HOME);
		const button = primary(page);
		const box = await button.boundingBox();
		if (!box) throw new Error("button has no box");

		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		const scale = await button.evaluate((el) => getComputedStyle(el).scale);
		expect(["none", "1"]).toContain(scale);
		await page.mouse.up();
	});
});

test.describe("header scroll state", () => {
	test("gains a shadow after scrolling and loses it back at the top", async ({ page }) => {
		await page.goto(HOME);
		const header = page.locator("#main-header");
		// Tailwind's shadow-none computes to transparent shadows rather than the keyword `none`,
		// so measure the largest alpha across all shadow layers instead
		const shadowAlpha = () =>
			header.evaluate((el) => {
				const colors = getComputedStyle(el).boxShadow.match(/rgba?\([^)]*\)/g) ?? [];
				return Math.max(
					0,
					...colors.map((c) => {
						const parts = c.replace(/rgba?\(|\)/g, "").split(",");
						return parts.length === 4 ? Number(parts[3]) : 1;
					})
				);
			});

		expect(await shadowAlpha()).toBe(0);

		await page.evaluate(() => window.scrollTo(0, 400));
		await expect(header).toHaveAttribute("data-scrolled", "true");
		await expect.poll(shadowAlpha).toBeGreaterThan(0);

		await page.evaluate(() => window.scrollTo(0, 0));
		await expect(header).toHaveAttribute("data-scrolled", "false");
		await expect.poll(shadowAlpha).toBe(0);
	});
});

test.describe("first screen from the first frame", () => {
	// Lighthouse ignores an element until it is visible, so nothing that can be the largest
	// element of the first screen may start transparent. The scripts are blocked and the page is
	// sampled as soon as the page is parsed and the stylesheet is in. The failsafe is held, so a slow
	// runner cannot show everything (and drop `motion-on`) before the sample: the hidden state is
	// still in force.
	const firstCards = (page: Page) =>
		page.locator("[data-product-grid]").first().locator("[data-product-item]:nth-of-type(-n+3)");
	const wikiCards = (page: Page) => page.locator("[data-wiki-item]:nth-of-type(-n+3)");
	const firstSection = (page: Page) => page.locator("main ol > li:has(> section)").first();

	// `block` is the content that follows the hero, `count` how many elements it must match at least
	const PAGES: { path: string; block?: (page: Page) => Locator; count?: number }[] = [
		{ path: "/ua/" },
		{ path: "/ua/contact/" },
		{ path: "/ua/about/" },
		{ path: CATEGORY, block: firstCards, count: 3 },
		{ path: "/ua/catalogue/industry/food-beverage/", block: firstCards, count: 1 },
		{ path: "/ua/catalogue/equipment/checkweigher/hc-a/" },
		{ path: "/ua/wiki/", block: wikiCards, count: 3 },
		{ path: "/ua/wiki/load-cell/" },
		{ path: "/ua/privacy/", block: firstSection, count: 1 },
		{ path: "/ua/terms/", block: firstSection, count: 1 },
	];

	/** Each element's opacity with that of all its ancestors, the way it is painted */
	const paintedOpacity = (target: Locator) =>
		target.evaluateAll((els) =>
			els.map((el) => {
				let opacity = 1;
				for (let node: Element | null = el; node; node = node.parentElement) {
					opacity *= Number(getComputedStyle(node).opacity);
				}
				return { name: `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 80), opacity };
			})
		);

	for (const { path, block, count = 0 } of PAGES) {
		test(`${path}: the hero, first-screen pictures and what follows are opaque`, async ({
			page,
		}) => {
			await holdFailsafe(page);
			await page.route("**/_astro/**/*.js", (route) => route.abort());
			await page.goto(path, { waitUntil: "domcontentloaded" });
			await page.waitForFunction(() =>
				[...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].every(
					(link) => link.sheet !== null
				)
			);
			await expect(page.locator("html")).toHaveClass(/motion-on/);

			// Every picture is eager; the first-screen ones are those not marked low priority
			const hero = await paintedOpacity(
				page.locator('.hero-rise, .hero-media, img[loading="eager"]:not([fetchpriority="low"])')
			);
			const following = block ? await paintedOpacity(block(page)) : [];
			// Still in hidden-state mode, so this is not a pass by the failsafe
			await expect(page.locator("html")).toHaveClass(/motion-on/);
			// Neither part may pass vacuously
			expect(hero.length).toBeGreaterThan(0);
			expect(following.length).toBeGreaterThanOrEqual(count);
			expect([...hero, ...following].filter((item) => item.opacity !== 1)).toEqual([]);
		});
	}

	test("the first card of a listing loads its picture first", async ({ page }) => {
		for (const path of [CATEGORY, "/ua/catalogue/industry/food-beverage/", "/ua/wiki/"]) {
			await page.goto(path, { waitUntil: "domcontentloaded" });
			const pictures = page.locator("[data-product-item] img, [data-wiki-item] img");
			await expect(pictures.first()).toHaveAttribute("fetchpriority", "high");
			await expect(pictures.first()).toHaveAttribute("loading", "eager");
			await expect(
				page.locator(':is([data-product-item], [data-wiki-item]) img[fetchpriority="high"]')
			).toHaveCount(1);
		}
	});
});

test.describe("technical field canvas", () => {
	/**
	 * True once the bitmap matches the box's current size (so the observer has run for this
	 * viewport) and the middle of it, away from the corner a stale default-size draw would
	 * touch, holds ink.
	 */
	const drawnAtCurrentSize = (page: Page) =>
		page
			.locator("canvas[data-technical-field]")
			.first()
			.evaluate((el) => {
				const canvas = el as HTMLCanvasElement;
				const dpr = Math.min(window.devicePixelRatio || 1, 2);
				// Within a pixel, and from the box itself: its width can be a fraction of a pixel
				const box = canvas.getBoundingClientRect();
				const near = (bitmap: number, side: number) => Math.abs(bitmap - side * dpr) <= 1;
				const sized =
					box.width > 0 && near(canvas.width, box.width) && near(canvas.height, box.height);
				if (!sized) return false;
				const [x, y] = [Math.floor(canvas.width / 4), Math.floor(canvas.height / 4)];
				const [w, h] = [Math.floor(canvas.width / 2), Math.floor(canvas.height / 2)];
				const data = canvas.getContext("2d")?.getImageData(x, y, w, h).data;
				if (!data) return false;
				for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true;
				return false;
			});

	test("reduced motion: the static frame survives a resize", async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto(HOME);
		await expect.poll(() => drawnAtCurrentSize(page), { timeout: 15_000 }).toBe(true);
		await page.setViewportSize({ width: 900, height: 700 });
		await expect.poll(() => drawnAtCurrentSize(page), { timeout: 15_000 }).toBe(true);
	});
});
