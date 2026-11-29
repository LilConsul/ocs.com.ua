import { describe, expect, it } from "bun:test";
import { eagerAllPictures, LCP_WAIT_MS, loadPicturesAfterLoad } from "@/lib/eager-after-load";

type FakeImg = { loading: string };

/** A root whose querySelectorAll honours only the selector the module must use */
function rootWith(images: FakeImg[]) {
	return {
		querySelectorAll: (selector: string) =>
			selector === 'img[loading="lazy"]' ? images.filter((i) => i.loading === "lazy") : [],
	};
}

describe("eagerAllPictures", () => {
	it("switches every lazy picture to eager and leaves the others", () => {
		const images = [{ loading: "lazy" }, { loading: "eager" }, { loading: "lazy" }];
		expect(eagerAllPictures(rootWith(images) as unknown as ParentNode)).toBe(2);
		expect(images.map((i) => i.loading)).toEqual(["eager", "eager", "eager"]);
	});

	it("does nothing on a page without lazy pictures", () => {
		expect(eagerAllPictures(rootWith([{ loading: "eager" }]) as unknown as ParentNode)).toBe(0);
	});
});

describe("loadPicturesAfterLoad", () => {
	interface Options {
		readyState?: string;
		lcp?: boolean;
		mainPicture?: boolean;
	}

	/** Runs the module against a fake page; `paint(el)` reports an LCP entry for `el` */
	function env({ readyState = "loading", lcp = true, mainPicture = true }: Options = {}) {
		const images = [{ loading: "lazy" }];
		const main = { loading: "eager" };
		const load: (() => void)[] = [];
		const timers: { fn: () => void; ms: number }[] = [];
		let callback: ((list: { getEntries: () => { element: unknown }[] }) => void) | undefined;
		let observed: PerformanceObserverInit | undefined;
		let disconnected = false;
		class FakeObserver {
			static supportedEntryTypes = lcp ? ["largest-contentful-paint"] : ["paint"];
			constructor(cb: typeof callback) {
				callback = cb;
			}
			observe(init: PerformanceObserverInit) {
				observed = init;
			}
			disconnect() {
				disconnected = true;
			}
		}
		const doc = {
			readyState,
			...rootWith(images),
			querySelector: (selector: string) =>
				selector === 'img[fetchpriority="high"]' && mainPicture ? main : null,
		};
		const win = {
			PerformanceObserver: FakeObserver,
			addEventListener: (type: string, fn: () => void, opts?: AddEventListenerOptions) => {
				expect(type).toBe("load");
				expect(opts?.once).toBe(true);
				load.push(fn);
			},
			setTimeout: (fn: () => void, ms: number) => timers.push({ fn, ms }),
		};
		loadPicturesAfterLoad(doc as unknown as Document, win as unknown as Window);
		return {
			images,
			main,
			fireLoad: () => {
				for (const fn of load) fn();
			},
			paint: (element: unknown) => callback?.({ getEntries: () => [{ element }] }),
			timers,
			observed: () => observed,
			disconnected: () => disconnected,
		};
	}

	it("does nothing before the page has loaded", () => {
		const page = env();
		page.paint(page.main);
		expect(page.images[0].loading).toBe("lazy");
	});

	it("after load, waits until the main picture has painted", () => {
		const page = env();
		page.fireLoad();
		expect(page.observed()).toEqual({ type: "largest-contentful-paint", buffered: true });
		page.paint({ heading: true });
		expect(page.images[0].loading).toBe("lazy");
		page.paint(page.main);
		expect(page.images[0].loading).toBe("eager");
		expect(page.disconnected()).toBe(true);
	});

	it("on a page without a main picture, starts at the first paint after load", () => {
		const page = env({ mainPicture: false });
		page.fireLoad();
		page.paint({ heading: true });
		expect(page.images[0].loading).toBe("eager");
	});

	it("starts anyway when no paint is reported in time (prerender, a hidden tab)", () => {
		const page = env();
		page.fireLoad();
		expect(page.timers.map((t) => t.ms)).toEqual([LCP_WAIT_MS]);
		page.timers[0].fn();
		expect(page.images[0].loading).toBe("eager");
		expect(page.disconnected()).toBe(true);
	});

	it("starts right after load where the browser reports no LCP", () => {
		const page = env({ lcp: false });
		page.fireLoad();
		expect(page.images[0].loading).toBe("eager");
	});

	it("runs the after-load step at once when the page has already loaded", () => {
		const page = env({ readyState: "complete" });
		page.paint(page.main);
		expect(page.images[0].loading).toBe("eager");
	});

	it("switches the pictures once even if both the paint and the timer come", () => {
		const page = env();
		page.fireLoad();
		page.paint(page.main);
		page.images[0].loading = "lazy";
		page.timers[0].fn();
		expect(page.images[0].loading).toBe("lazy");
	});
});
