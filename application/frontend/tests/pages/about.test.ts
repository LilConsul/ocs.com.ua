import { describe, expect, it } from "bun:test";
import cityData from "@/data/city-coordinates.json";
import partnersRaw from "@/data/partners.json";
import {
	aggregateCityHubs,
	calculateGlobalStats,
	getAllPartnersList,
	getSectorBreakdowns,
} from "@/lib/about/partners-data";
import type { PartnersData } from "@/lib/about/types";

describe("About Us page data & integrity", () => {
	const data = partnersRaw as PartnersData;

	it("adds up the total equipment from its three kinds", () => {
		const stats = calculateGlobalStats(data);
		expect(stats.total).toBe(stats.cw + stats.md + stats.tqs);
	});

	it("places every city hub on a city that has coordinates", () => {
		const known = cityData.cities.map((c) => c.name.en);
		for (const hub of aggregateCityHubs(data)) expect(known).toContain(hub.id);
	});

	it("has all partner items formatted with required fields", () => {
		const partners = getAllPartnersList(data);
		for (const p of partners) {
			expect(p.name.en).toBeTruthy();
			expect(p.name.ua).toBeTruthy();
			expect(["food", "pharma", "household"]).toContain(p.category);
		}
	});

	it("keeps the per-sector totals consistent with the global total", () => {
		const sectorTotal = getSectorBreakdowns(data).reduce((sum, s) => sum + s.stats.total, 0);
		expect(sectorTotal).toBe(calculateGlobalStats(data).total);
	});
});
