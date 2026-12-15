import { describe, expect, it, spyOn } from "bun:test";
import cityData from "@/data/city-coordinates.json";
import partnersRaw from "@/data/partners.json";
import {
	aggregateCityHubs,
	calculateGlobalStats,
	FOUNDING_YEAR,
	getAllPartnersList,
	getSectorBreakdowns,
	getSiteStats,
} from "@/lib/about/partners-data";
import type { PartnersData } from "@/lib/about/types";
import { imageFixtures } from "../../helpers/mocks";

describe("partners data processing", () => {
	const data = partnersRaw as PartnersData;

	it("calculates global equipment totals accurately", () => {
		const stats = calculateGlobalStats(data);
		expect(stats.total).toBe(stats.md + stats.cw + stats.tqs);
	});

	it("aggregates city hubs with the coordinates, equipment and clients of their partners", () => {
		const city = cityData.cities[0];
		const name = { en: "Fixture client", ua: "Клієнт" };
		const hubs = aggregateCityHubs({
			food: [
				{ name, adres: [city.name.en], equipment: { md: 2, cw: 1 } },
				{ name: { en: "Other", ua: "Інший" }, adres: [city.name.en], equipment: { tqs: 4 } },
			],
			household: [],
			pharma: [],
		});

		expect(hubs).toHaveLength(1);
		expect(hubs[0].id).toBe(city.name.en);
		expect(hubs[0].coords).toEqual([city.lat, city.lng]);
		expect(hubs[0].stats).toEqual({ md: 2, cw: 1, tqs: 4, total: 7 });
		expect(hubs[0].clients.map((c) => c.en)).toEqual(["Fixture client", "Other"]);
	});

	it("skips a hub for a city without coordinates", () => {
		const warn = spyOn(console, "warn").mockImplementation(() => undefined);
		const hubs = aggregateCityHubs({
			food: [{ name: { en: "A", ua: "А" }, adres: ["NonExistentCity123"] }],
			household: [],
			pharma: [],
		});
		warn.mockRestore();
		expect(hubs).toEqual([]);
	});
	it("groups sector breakdowns for food, pharma, and household", () => {
		const sectors = getSectorBreakdowns(data);
		expect(sectors).toHaveLength(3);

		const food = sectors.find((s) => s.category === "food");
		const pharma = sectors.find((s) => s.category === "pharma");
		const household = sectors.find((s) => s.category === "household");

		expect(food).toBeDefined();
		expect(pharma).toBeDefined();
		expect(household).toBeDefined();

		expect(food?.clientCount).toBe(data.food.length);
		expect(pharma?.clientCount).toBe(data.pharma.length);
		expect(household?.clientCount).toBe(data.household.length);
	});

	it("derives site-wide headline stats from the partner data", () => {
		const site = getSiteStats(data, new Date("2026-06-01"));
		expect(site.clients).toBe(getAllPartnersList(data).length);
		expect(site.systems).toBe(calculateGlobalStats(data).total);
		expect(site.years).toBe(2026 - FOUNDING_YEAR);
	});

	it("counts years from the founding year, so they grow on later builds", () => {
		expect(getSiteStats(data, new Date("2013-03-01")).years).toBe(0);
		expect(getSiteStats(data, new Date("2033-03-01")).years).toBe(20);
	});

	it("formats flattened partner client list with sector tag", () => {
		const all = getAllPartnersList(data);
		const expectedLength = data.food.length + data.household.length + data.pharma.length;
		expect(all).toHaveLength(expectedLength);
		expect(all.every((p) => ["food", "pharma", "household"].includes(p.category))).toBe(true);
	});

	it("drops a logo whose file is missing but keeps the partner", () => {
		const warn = spyOn(console, "warn").mockImplementation(() => undefined);
		const name = { en: "Ghost", ua: "Привид" };
		const list = getAllPartnersList({
			food: [
				{ name, logo: "/assets/partners/deleted-in-cms.webp" },
				{ name, logo: "/assets/partners/p.webp" },
				{ name },
			],
			household: [],
			pharma: [],
		});
		warn.mockRestore();
		expect(list.map((p) => p.logo)).toEqual([
			undefined,
			imageFixtures["/src/assets/partners/p.webp"],
			undefined,
		]);
	});
});
