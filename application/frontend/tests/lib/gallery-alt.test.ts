import { describe, expect, it } from "bun:test";
import { galleryAlts, photoView } from "@/lib/gallery-alt";

describe("photoView", () => {
	it("reads the view from source and processed file names", () => {
		expect(photoView("/assets/equipment/hc-ml/hc-ml-left.webp")).toBe("left");
		expect(photoView("/_astro/hc-a-front.Ab12Cd.webp")).toBe("front");
		expect(photoView("/_astro/hc-sl-right_2x.webp")).toBe("right");
	});

	it("ignores names without a view and words that only contain one", () => {
		expect(photoView("/_astro/metron-07-ci-h-0-1030x580.rYpd0oa5.jpeg")).toBeUndefined();
		expect(photoView("/_astro/frontline-07.webp")).toBeUndefined();
	});
});

describe("galleryAlts", () => {
	it("names the view of each photo, in both languages", () => {
		const sources = ["/a/hc-ml-left.webp", "/a/hc-ml-front.webp", "/a/hc-ml-right.webp"];
		expect(galleryAlts("HC-ML Catchweigher", sources, "en")).toEqual([
			"HC-ML Catchweigher, left view",
			"HC-ML Catchweigher, front view",
			"HC-ML Catchweigher, right view",
		]);
		const ua = galleryAlts("Кетчвейєр HC-ML", sources, "ua");
		expect(new Set(ua).size).toBe(3);
		expect(ua.every((alt) => alt.startsWith("Кетчвейєр HC-ML, "))).toBe(true);
	});

	it("falls back to the title, numbered after the first photo", () => {
		expect(galleryAlts("Metron 07CI", ["/a/m-0.jpeg", "/a/m-3.jpeg"], "en")).toEqual([
			"Metron 07CI",
			"Metron 07CI - 2",
		]);
		expect(galleryAlts("Metron 07CI", ["/a/m-0.jpeg"], "en")).toEqual(["Metron 07CI"]);
	});
});
