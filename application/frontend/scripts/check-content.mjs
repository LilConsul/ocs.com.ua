#!/usr/bin/env node
/**
 * Prints warnings for content that points at something that no longer exists (a deleted
 * image, city, industry, product or page). The site builds fine without it: the build skips or
 * filters such a reference. So this only reports and always exits 0; it never fails CI.
 *
 * Usage: node scripts/check-content.mjs
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const json = (root, path) => JSON.parse(readFileSync(join(root, path), "utf8"));

function walk(dir) {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
		d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]
	);
}

function frontmatter(file) {
	const match = readFileSync(file, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/);
	return (match && parse(match[1])) || {};
}

const baseName = (file) => file.replace(/^.*[\\/]/, "").replace(/\.ua\.md$/, "");

/** @param {string} root the frontend folder; returns one warning per problem */
export function findContentWarnings(root) {
	const warnings = [];
	const missingAsset = (path) => !existsSync(join(root, "src", decodeURIComponent(path)));
	const categories = json(root, "src/data/equipment-types.json").ua.categories.map((c) => c.slug);
	const industries = json(root, "src/data/industries.json").ua.industries.map((i) => i.slug);
	const cities = json(root, "src/data/city-coordinates.json").cities.map((c) => c.name.en);
	const partners = json(root, "src/data/partners.json");
	const documents = json(root, "src/data/documents.json");
	const redirects = json(root, "src/data/legacy-redirects.json").redirects;

	const productDir = join(root, "src/content/equipment");
	const products = walk(productDir)
		.filter((f) => /\.ua\.md$/.test(f) && !/[\\/]_/.test(f))
		.map((file) => ({
			category: file.slice(productDir.length + 1).split(/[\\/]/)[0],
			slug: baseName(file),
			data: frontmatter(file),
		}));
	const used = new Set();
	for (const { category, slug, data } of products) {
		const name = `${category}/${slug}`;
		if (!categories.includes(category)) {
			warnings.push(`Product ${name}: category folder is not a known category`);
		}
		for (const industry of data.industries ?? []) {
			used.add(industry);
			if (!industries.includes(industry)) {
				warnings.push(`Product ${name}: unknown industry "${industry}"`);
			}
		}
		for (const image of data.gallery ?? []) {
			if (missingAsset(image)) warnings.push(`Product ${name}: gallery image ${image} is missing`);
		}
	}
	for (const industry of industries) {
		if (!used.has(industry)) warnings.push(`Industry "${industry}" has no product`);
	}

	const articles = walk(join(root, "src/content/wiki")).filter((f) => /\.ua\.md$/.test(f));
	for (const file of articles) {
		const data = frontmatter(file);
		const name = baseName(file);
		if (data.coverImage && missingAsset(data.coverImage)) {
			warnings.push(`Article ${name}: cover image ${data.coverImage} is missing`);
		}
		for (const category of data.equipmentCategories ?? []) {
			if (!categories.includes(category)) {
				warnings.push(`Article ${name}: unknown category "${category}"`);
			}
		}
	}

	for (const [sector, list] of Object.entries(partners)) {
		for (const partner of list) {
			for (const city of partner.adres ?? []) {
				if (!cities.includes(city)) {
					warnings.push(`City "${city}" (${sector}/${partner.name.en}) is not in the city list`);
				}
			}
			if (partner.logo && missingAsset(partner.logo)) {
				warnings.push(`Partner ${partner.name.en}: logo ${partner.logo} is missing`);
			}
		}
	}

	for (const path of Object.values(documents)) {
		if (path && !existsSync(join(root, "public", path))) {
			warnings.push(`Authorization file ${path} is missing`);
		}
	}

	const pages = new Set([
		"/ua/",
		"/ua/about/",
		"/ua/contact/",
		"/ua/privacy/",
		"/ua/terms/",
		"/ua/wiki/",
	]);
	for (const slug of categories) pages.add(`/ua/catalogue/equipment/${slug}/`);
	for (const { category, slug } of products) {
		pages.add(`/ua/catalogue/equipment/${category}/${slug}/`);
	}
	for (const slug of industries) pages.add(`/ua/catalogue/industry/${slug}/`);
	for (const file of articles) pages.add(`/ua/wiki/${baseName(file)}/`);
	for (const { from, to } of redirects) {
		if (!pages.has(to))
			warnings.push(`Old address ${from} redirects to ${to}, which does not exist`);
	}

	const options = join(root, "src/lib/contact/options.ts");
	if (existsSync(options)) {
		const block =
			readFileSync(options, "utf8").match(/EQUIPMENT_SLUGS = \[([\s\S]*?)\]/)?.[1] ?? "";
		const offered = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
		for (const slug of categories.filter((s) => s !== "catchweigher")) {
			if (!offered.includes(slug)) {
				warnings.push(
					`Category "${slug}" is missing from the contact form list (src/lib/contact/options.ts)`
				);
			}
		}
	}
	return warnings;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	const root = join(dirname(fileURLToPath(import.meta.url)), "..");
	const warnings = findContentWarnings(root);
	const ci = process.env.GITHUB_ACTIONS === "true";
	for (const w of warnings) console.log(ci ? `::warning::${w}` : `warning: ${w}`);
	console.log(
		warnings.length ? `${warnings.length} content warning(s)` : "Content references are consistent"
	);
}
