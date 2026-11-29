/**
 * Pictures below the first screen are `loading="lazy" fetchpriority="low"` in the HTML, so they
 * do not compete with the first screen for the connection. Once the page has loaded and its main
 * picture has painted, this turns them all eager: they download right away, before the visitor
 * scrolls to them. Without JavaScript they stay natively lazy.
 *
 * Why wait for the paint and not only `load`: the main picture can paint after `load` (seen
 * locally: load at about 0.2 s, the hero painted at about 0.7 s). Downloads started before that
 * paint count against Largest Contentful Paint in Lighthouse and PageSpeed.
 */

/** How long to wait for a paint after `load` before starting anyway (prerender, hidden tab) */
export const LCP_WAIT_MS = 3000;

const LCP = "largest-contentful-paint";

/** Switches every lazy picture under `root` to eager; returns how many it switched */
export function eagerAllPictures(root: ParentNode): number {
	const images = root.querySelectorAll<HTMLImageElement>('img[loading="lazy"]');
	for (const img of images) img.loading = "eager";
	return images.length;
}

/**
 * Runs `eagerAllPictures` after the window `load` event, once the main picture
 * (`img[fetchpriority="high"]`, or any first paint on a page without one) has painted
 */
export function loadPicturesAfterLoad(doc: Document = document, win: Window = window): void {
	let done = false;
	const start = () => {
		if (done) return;
		done = true;
		eagerAllPictures(doc);
	};

	const afterLoad = () => {
		const Observer = win.PerformanceObserver;
		if (!Observer?.supportedEntryTypes?.includes(LCP)) {
			start();
			return;
		}
		const main = doc.querySelector('img[fetchpriority="high"]');
		const observer = new Observer((list) => {
			const painted = list
				.getEntries()
				.some((entry) => !main || (entry as LargestContentfulPaint).element === main);
			if (!painted) return;
			observer.disconnect();
			start();
		});
		observer.observe({ type: LCP, buffered: true });
		win.setTimeout(() => {
			observer.disconnect();
			start();
		}, LCP_WAIT_MS);
	};

	if (doc.readyState === "complete") afterLoad();
	else win.addEventListener("load", afterLoad, { once: true });
}
