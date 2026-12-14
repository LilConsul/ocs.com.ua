import { getInlineTranslations, type Lang } from "@/i18n";

type View = "front" | "left" | "right";

/** Product photos are named by the side they show, e.g. hc-ml-left.webp, hc-a-front.Ab12.webp */
export function photoView(src: string): View | undefined {
	const name = src.split(/[/\\]/).pop() ?? "";
	return name.match(/(?:^|[-_])(front|left|right)(?=[-_.])/)?.[1] as View | undefined;
}

/**
 * Alt text for every photo of a product gallery. Photos named by their view get it in the
 * alt ("HC-ML, left view"); others get the product name, numbered when there are several.
 */
export function galleryAlts(title: string, sources: string[], lang: Lang): string[] {
	const _ = getInlineTranslations(lang);
	const viewLabel: Record<View, string> = {
		front: _("front view"),
		left: _("left view"),
		right: _("right view"),
	};
	return sources.map((src, i) => {
		const view = photoView(src);
		if (view) return `${title}, ${viewLabel[view]}`;
		return sources.length > 1 && i > 0 ? `${title} - ${i + 1}` : title;
	});
}
