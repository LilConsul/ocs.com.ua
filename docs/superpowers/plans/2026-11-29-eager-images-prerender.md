# Eager Images, Working Skeletons, Catalogue Prerender Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every picture starts downloading at page load, a still-loading picture shows a gray pulsing block instead of alt text, and catalogue and industry pages are prerendered on hover in Chromium.

**Architecture:** Components switch every `<Image>`/`<img>` from `loading="lazy"` to `loading="eager"` with three priority tiers. The skeleton CSS stops hiding the picture (`opacity: 0`) and hides only its alt text, so one rule covers eager pictures and stays LCP-safe. A speculation rules JSON, defined in `src/lib/speculation-rules.ts`, is inlined into `<head>` by `Layout.astro`.

**Tech Stack:** Astro 7.4, Tailwind 4, bun test, Playwright (Chromium, Firefox, WebKit).

**Spec:** `docs/superpowers/specs/2026-11-29-eager-images-prerender-design.md`

All paths below are relative to `application/frontend` unless they start with `docs/` or `AGENTS.md`.

## Global Constraints

- No `loading="lazy"` left anywhere in `src/`.
- Priority tiers: the page's LCP picture `fetchpriority="high"`; first-screen pictures that are not the LCP (cards with `eager` prop, index > 0) no `fetchpriority`; every other picture `fetchpriority="low"`.
- Nothing in the first screen starts at opacity 0 (LCP rule, `docs/info/pagespeed.md`).
- Without JavaScript nothing is hidden and alt text has its normal color (`html.skeleton-on` is never set).
- PageSpeed must stay 98 to 100; below 98 on any measured page, stop and report.
- Prerender only links matching `/*/catalogue/equipment/*` and `/*/catalogue/industry/*`, eagerness `moderate`, never `.md` copies. Do not enable `experimental.clientPrerender`. Keep `prefetch: { prefetchAll: true, defaultStrategy: "hover" }` as is.
- No third-party script on page load; Plerdy stays on real input.
- Commits: `type(scope): subject`, lowercase, imperative, at most 72 characters, no emojis, and NO `Co-Authored-By` line (AGENTS.md rule overrides any attribution reminder). Run `bun run check:fix` before each commit.

## Review Focus

1. A picture that fails to load (404 or aborted): the skeleton must end (`data-loaded` set), never a stuck gray block. Test in Task 2.
1. A picture already in the cache on a second visit: no pulse, shown at once. Existing test, kept in Task 2.
1. Reduced motion: gray block without pulse, picture at opacity 1, alt text hidden while loading. Rewritten test in Task 2.
1. A prerendered catalogue page must not load Plerdy before the visitor arrives on it. Test in Task 3.
1. No JavaScript: every skeleton picture at opacity 1 and its alt text not transparent. Updated test in Task 2.

______________________________________________________________________

### Task 1: Every picture eager, with priority tiers

**Files:**

- Modify: `src/components/catalogue/ProductCard.astro:80-81`
- Modify: `src/components/wiki/WikiCard.astro:74-75`
- Modify: `src/components/catalogue/ProductGallery.astro:203,270,315`
- Modify: `src/components/catalogue/RelatedEquipment.astro:91`
- Modify: `src/components/homepage/FeaturedEquipment.astro:142,229`
- Modify: `src/components/homepage/PartnersSection.astro:158`
- Modify: `src/components/about/ClientDirectory.astro:172`
- Create: `tests/config/eager-images.test.ts`

**Interfaces:**

- Produces: the `eager` prop on `ProductCard` and `WikiCard` keeps its name and type (`eager?: boolean`) and still means "first screen": no `reveal` class, no `fetchpriority="low"`. It no longer changes `loading`.

- [ ] **Step 1: Write the failing test** in `tests/config/eager-images.test.ts` (same file walking helper style as `tests/config/motion-classes.test.ts`):

```ts
describe("picture loading", () => {
	it("no picture in src is lazy", () => {
		// every .astro file under src/
		expect(offenders(/loading=["{]?\s*["']?lazy/)).toEqual([]);
		expect(offenders(/\?\s*"eager"\s*:\s*"lazy"/)).toEqual([]);
	});

	it("every <Image> and <img> in a component states loading or priority", () => {
		// For each <Image ... /> or <img ... > tag in src/components and src/pages:
		// the tag text contains `loading=` or `priority` (HeroSection uses `priority`)
		// Header.astro's logo <img> is the one allowed exception
		expect(tagsWithout(/loading=|\bpriority\b/)).toEqual(["components/Header.astro"]);
	});
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `bun test tests/config/eager-images.test.ts`
Expected: FAIL, listing the lazy files (ProductCard, WikiCard, ProductGallery, RelatedEquipment, FeaturedEquipment, PartnersSection, ClientDirectory).

- [ ] **Step 3: Change the components**

- ProductCard and WikiCard: `loading="eager"`; `fetchpriority={eager ? (index === 0 ? "high" : undefined) : "low"}`.

- Every other listed `loading="lazy"`: `loading="eager" fetchpriority="low"`. Gallery photos with `hidden` get the same.

- Do not touch the ProductGallery stage (`:150`, already eager and high), the wiki cover in `[slug].astro`, HeroSection (`priority`) or the Header logo.

- [ ] **Step 4: Run the test and the build**

Run: `bun test tests/config/eager-images.test.ts && bun run build`
Expected: PASS, build succeeds.

- [ ] **Step 5: Commit**

```bash
git add src/components tests/config/eager-images.test.ts
git commit -m "perf(frontend): load every picture eagerly with priority tiers"
```

### Task 2: Skeleton hides alt text, not the picture

**Files:**

- Modify: `src/styles/global.css:475-524` (skeleton block)
- Modify: `src/lib/skeleton-on.js` (header comment only), `src/lib/image-skeleton.ts` (doc comment only)
- Modify: `tests/e2e/skeleton.e2e.ts`

**Interfaces:**

- Consumes: Task 1 (no lazy pictures exist, so tests can no longer pick a lazy card).

- Produces: unchanged `.skeleton` / `[data-loaded]` / `html.skeleton-on` contract and unchanged `markLoaded`, `initImageSkeletons` exports.

- [ ] **Step 0: Confirm the root cause first.** On the dev build (`bun run build && bun run preview`), throttle to Slow 3G in the browser pane and open `/ua/catalogue/equipment/checkweigher/`. Confirm that eager card pictures show alt text while loading and lazy ones are hidden by `opacity: 0`. If the cause is something else, stop and report before changing CSS.

- [ ] **Step 1: Rewrite the e2e tests** in `tests/e2e/skeleton.e2e.ts`:

  - Drop `lazyCardWrapper`; use the first card wrapper (`firstCardWrapper`) everywhere, and probe its URLs in `firstCardImageUrls` from it.
  - Add `const colorOf = (el: Locator) => el.evaluate((n) => getComputedStyle(n).color);` and `const TRANSPARENT = "rgba(0, 0, 0, 0)";`.
  - "pulse while the picture loads": while held, `animationOf(wrapper) !== "none"`, wrapper background `!== TRANSPARENT`, `opacityOf(img) === 1`, `colorOf(img) === TRANSPARENT`. After release: `data-loaded`, `colorOf(img) !== TRANSPARENT`, animation `"none"`.
  - "the skeleton stays up while the page scripts have not arrived": same held-state assertions (opacity 1, color transparent, gray background) before and after scripts run.
  - "reduced motion": animation `"none"`, background `!== TRANSPARENT`, `opacityOf(img) === 1`, `colorOf(img) === TRANSPARENT`.
  - New test "a picture that fails to load ends its skeleton": `page.route` aborting exactly the first card's URLs, goto `CATEGORY`, expect `data-loaded` within 10 s and animation `"none"`.
  - "no JavaScript": add `colorOf(firstCardWrapper(page).locator("img")) !== TRANSPARENT`.
  - Keep "a cached picture shows no pulse" and `expectNothingStuck` (its scrolling comment becomes "so every picture comes into view"); they check `data-loaded` plus opacity 1, which stays true.

- [ ] **Step 2: Run them and see the held-state checks fail**

Run: `bun run build && bunx playwright test tests/e2e/skeleton.e2e.ts --project=chromium`
Expected: FAIL on `colorOf(img) === TRANSPARENT` (today alt text keeps its color) and on opacity 1 checks where the old rule still applies.

- [ ] **Step 3: Change the CSS**

- Delete the two `opacity: 0` selectors and the `:not([loading="eager"])` exception.

- Add, under `html.skeleton-on .skeleton:not([data-loaded])`, a rule for `> img` and `> picture > img`: `color: transparent` (hides alt text in all three engines). Add whatever an engine also needs to drop its alt box or broken-image outline while loading, if Step 0 showed one (for example `outline: none`); verify in Firefox and WebKit.

- Remove `opacity` from the transition-property list (the picture no longer fades); keep the transform properties and their durations so card hover zoom is unchanged.

- Keep the background, the radius layer, the pulse and its reduced-motion gate as they are.

- Rewrite the comment above the block and the headers of `skeleton-on.js` and `image-skeleton.ts` to say: the picture is never hidden, only its alt text, so it paints as its bytes arrive and the same rule is safe for the LCP picture.

- [ ] **Step 4: Run the skeleton tests in all browsers, plus motion and unit tests**

Run: `bun run build && bunx playwright test tests/e2e/skeleton.e2e.ts tests/e2e/motion.e2e.ts && bun test`
Expected: all PASS in chromium, firefox and webkit.

- [ ] **Step 5: Commit**

```bash
git add src/styles/global.css src/lib/skeleton-on.js src/lib/image-skeleton.ts tests/e2e/skeleton.e2e.ts
git commit -m "fix(frontend): show skeletons on eager pictures and hide alt text"
```

### Task 3: Prerender catalogue and industry pages on hover

**Files:**

- Create: `src/lib/speculation-rules.ts`
- Modify: `src/layouts/Layout.astro` (head, next to the `skeletonOn` inline script around `:98`)
- Create: `tests/lib/speculation-rules.test.ts`
- Create: `tests/e2e/prerender.e2e.ts`

**Interfaces:**

- Produces: `export const SPECULATION_RULES` (plain object, `as const`) and `export const speculationRulesJson: string` (`JSON.stringify(SPECULATION_RULES)`) from `@/lib/speculation-rules`.

- [ ] **Step 1: Write the failing unit test** `tests/lib/speculation-rules.test.ts`:

```ts
import { SPECULATION_RULES, speculationRulesJson } from "@/lib/speculation-rules";

it("prerenders catalogue and industry links on hover, never .md copies", () => {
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
	expect(JSON.parse(speculationRulesJson)).toEqual(SPECULATION_RULES);
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `bun test tests/lib/speculation-rules.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `src/lib/speculation-rules.ts`** with a short comment (Chromium only; other browsers ignore the script and keep Astro's hover prefetch), and add to `Layout.astro` head: `<script type="speculationrules" is:inline set:html={speculationRulesJson} />`.

- [ ] **Step 4: Write the e2e test** `tests/e2e/prerender.e2e.ts`, Chromium only (`test.skip(browserName !== "chromium")`), Plerdy counted with the `countRequests` pattern from `weight.e2e.ts`:

  - "the page carries the rules": on `/ua/`, `script[type="speculationrules"]` text parses and equals `SPECULATION_RULES`.
  - "hovering a catalogue link prerenders it": on `/ua/`, hover the first `a[href*="/catalogue/equipment/"]`, wait 1 s, click it, then expect `performance.getEntriesByType("navigation")[0].activationStart > 0` on the new page.
  - "a prerendered page does not load Plerdy before it is shown": after the hover and wait but before the click, Plerdy request count is 0.
  - If headless Chromium does not prerender (activationStart stays 0 with the rules present), mark the second test `test.fixme` with that reason and check it by hand in the browser pane (DevTools, Application, Speculative loads), and report it.

- [ ] **Step 5: Run the tests**

Run: `bun test tests/lib/speculation-rules.test.ts && bun run build && bunx playwright test tests/e2e/prerender.e2e.ts tests/e2e/weight.e2e.ts --project=chromium`
Expected: PASS (or the documented fixme).

- [ ] **Step 6: Commit**

```bash
git add src/lib/speculation-rules.ts src/layouts/Layout.astro tests/lib/speculation-rules.test.ts tests/e2e/prerender.e2e.ts
git commit -m "perf(frontend): prerender catalogue and industry pages on hover"
```

### Task 4: Docs and PageSpeed check

**Files:**

- Modify: `AGENTS.md` (Motion bullet, LCP rule sentence)

- Modify: `docs/info/pagespeed.md:80` (First screen rule) and its test list near `:85`

- [ ] **Step 1: Update the docs.** AGENTS.md LCP sentence: every picture is `loading="eager"`; the main picture, or the first card of a listing, has `fetchpriority="high"`, the rest of the first row none, every other picture `fetchpriority="low"`; the skeleton never hides a picture, only its alt text. Add one line: catalogue and industry links are prerendered on hover through `src/lib/speculation-rules.ts`. Mirror the rule in `pagespeed.md` and add `prerender.e2e.ts` and `eager-images.test.ts` to its test list.

- [ ] **Step 2: Measure.** `bun run build && bun run preview`, then Lighthouse 13 (mobile, as in `docs/info/pagespeed.md` "How it was measured") on `/ua/`, `/ua/catalogue/equipment/checkweigher/` and `/ua/catalogue/equipment/checkweigher/hc-a/`, three runs each, median.
  Expected: Performance at least 98 and LCP not worse than the values in `docs/info/pagespeed/data.json` by more than 0.2 s. If not, stop and report the numbers before committing anything else.

- [ ] **Step 3: Full checks**

Run: `bun run check:fix && bun run ci && bun test && bun run test:e2e`
Expected: all PASS.

- [ ] **Step 4: Commit**

```bash
git add AGENTS.md docs/info/pagespeed.md
git commit -m "docs: describe eager pictures, skeleton and prerender rules"
```

### Task 5: Below-the-fold pictures lazy until `load`, then eager

Added after Task 4 stopped at the PageSpeed gate (home 84 to 77). The user picked "start after
page load"; the spec's Pictures approach and Design step 1 are updated.

**Files:**

- Create: `application/frontend/src/lib/eager-after-load.ts`
- Modify: `src/layouts/Layout.astro` (bundle script), every component with
  `loading="eager" fetchpriority="low"`, `ProductCard.astro`, `WikiCard.astro`
- Test: `tests/lib/eager-after-load.test.ts`, `tests/config/eager-images.test.ts`,
  `tests/e2e/pictures.e2e.ts`

**Interfaces:**

- Produces: `loadPicturesAfterLoad(doc: Document = document, win: Window = window): void` and
  `eagerAllPictures(root: ParentNode): number` (returns how many it switched).

- [ ] **Step 1: Failing tests.** Unit: `eagerAllPictures` switches every `img[loading="lazy"]`
  to eager and leaves other images alone; `loadPicturesAfterLoad` waits for `load` when
  `readyState` is not `complete` and runs at once when it is. Config: no literal
  `loading="eager"` with `fetchpriority="low"`; every literal `loading="lazy"` has
  `fetchpriority="low"`. E2e (all browsers): on `/ua/` at 1440x1000, after `load`, every
  non-hidden `img` reaches `complete && naturalWidth > 0` without scrolling, and the served HTML
  has lazy pictures.

- [ ] **Step 2: Run them.** Expected: FAIL (module missing, eager+low tags, no lazy in HTML).

- [ ] **Step 3: Implement.** Components back to `loading="lazy" fetchpriority="low"` for
  non-first-screen pictures (cards: `loading={eager ? "eager" : "lazy"}`); call
  `loadPicturesAfterLoad()` from the Layout bundle script.

- [ ] **Step 4: Run unit and the touched e2e suites.** Expected: PASS in all browsers.

- [ ] **Step 5: Lighthouse gate again** (home, category, product vs baseline `ee23866`).
  Expected: home score and LCP within 0.2 s of baseline.

- [ ] **Step 6: Commit** `perf(frontend): load pictures below the fold right after page load`,
  then Task 4's docs.
