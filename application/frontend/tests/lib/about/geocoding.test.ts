import { describe, expect, it } from "bun:test";
import cityData from "@/data/city-coordinates.json";
import { getCityCoordinates, resolveCityCoordinates } from "@/lib/about/geocoding";

// Any city of the data file: the CMS may rename or remove a particular one.
const city = cityData.cities[0];

describe("geocoding helper", () => {
	it("returns the stored coordinates and names of a known city", () => {
		const found = getCityCoordinates(city.name.en);
		expect(found).toBeDefined();
		expect(found?.lat).toBe(city.lat);
		expect(found?.lng).toBe(city.lng);
		expect(found?.name.ua).toBe(city.name.ua);
		expect(found?.name.en).toBe(city.name.en);
	});

	it("ignores surrounding spaces in the city name", () => {
		expect(getCityCoordinates(`  ${city.name.en} `)?.lat).toBe(city.lat);
	});

	it("returns undefined for unknown city in sync lookup", () => {
		const unknown = getCityCoordinates("NonExistentCity123");
		expect(unknown).toBeUndefined();
	});

	it("returns the stored coordinates of a known city without a network lookup", async () => {
		const result = await resolveCityCoordinates(city.name.en);
		expect(result.lat).toBe(city.lat);
		expect(result.lng).toBe(city.lng);
	});
});
