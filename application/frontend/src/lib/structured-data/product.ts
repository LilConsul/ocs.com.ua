import type { Lang } from "@/i18n";
import { absUrl, productId } from "./graph";
import type { SchemaNode, SiteOrigin } from "./types";

export interface ProductSpec {
	label: string;
	value: string;
}

export interface ProductSchemaInput {
	name: string;
	description: string;
	url: string;
	/** Kept for callers; the node has no translated text. */
	lang: Lang;
	site: SiteOrigin;
	sku?: string;
	category?: string;
	images?: string[] | null;
	specs?: ProductSpec[] | null;
	alternateName?: string[] | null;
	/** The `manufacturer` front matter field; brand and manufacturer are omitted without it. */
	manufacturer?: ProductManufacturer | null;
}

export type ProductManufacturer = "Wipotec" | "Mesutronic";

/**
 * The real maker of each product line. OS-Technology is the distributor, not the brand,
 * so it never appears here.
 */
const MANUFACTURERS: Record<
	ProductManufacturer,
	{ brand: string; legalName: string; url: string }
> = {
	Wipotec: { brand: "WIPOTEC", legalName: "WIPOTEC GmbH", url: "https://www.wipotec.com" },
	Mesutronic: {
		brand: "MESUTRONIC",
		legalName: "MESUTRONIC Gerätebau GmbH",
		url: "https://www.mesutronic.de",
	},
};

/**
 * Product node for a catalogue page. It has no Offer: products are sold on request, and an
 * Offer with price 0 would tell search engines the price is zero.
 */
export function productSchema({
	name,
	description,
	url,
	site,
	sku,
	category,
	images,
	specs,
	alternateName,
	manufacturer,
}: ProductSchemaInput): SchemaNode {
	const maker = manufacturer ? MANUFACTURERS[manufacturer] : undefined;
	const validImages = images?.filter(Boolean) ?? [];
	const validSpecs = specs?.filter((s) => s.label && s.value) ?? [];

	return {
		"@type": "Product",
		"@id": productId(url),
		name,
		alternateName: alternateName?.length ? alternateName : undefined,
		description: description || undefined,
		url,
		sku,
		category,
		image: validImages.length > 0 ? validImages.map((img) => absUrl(img, site)) : undefined,
		brand: maker ? { "@type": "Brand", name: maker.brand } : undefined,
		manufacturer: maker
			? { "@type": "Organization", name: maker.legalName, url: maker.url }
			: undefined,
		additionalProperty:
			validSpecs.length > 0
				? validSpecs.map((spec) => ({
						"@type": "PropertyValue",
						name: spec.label,
						value: spec.value,
					}))
				: undefined,
	};
}
