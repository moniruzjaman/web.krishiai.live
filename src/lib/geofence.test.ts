import { describe, expect, it } from "vitest";
import { areaUnits, isPointInsideFence, parseFence, polygonAreaSqMeters, sanitizeFenceText } from "./geofence";

// A ~1 km x 1 km square near Rajshahi (lat 24.36, lng 88.63).
const square: [number, number][] = [
  [24.36, 88.63],
  [24.36, 88.64],
  [24.37, 88.64],
  [24.37, 88.63],
];

describe("polygonAreaSqMeters", () => {
  it("computes a 0.01° square to the expected area", () => {
    // 0.01° lat ≈ 1.11 km, 0.01° lng at 24.36°N ≈ 1.01 km → ≈ 1.13 km²
    const area = polygonAreaSqMeters(square);
    expect(area).toBeGreaterThan(1_100_000);
    expect(area).toBeLessThan(1_160_000);
  });

  it("returns 0 for degenerate rings", () => {
    expect(polygonAreaSqMeters([])).toBe(0);
    expect(polygonAreaSqMeters([[24.36, 88.63], [24.37, 88.64]])).toBe(0);
  });

  it("is orientation independent", () => {
    expect(polygonAreaSqMeters(square)).toBeCloseTo(polygonAreaSqMeters([...square].reverse()), 0);
  });
});

describe("areaUnits", () => {
  it("converts to decimal acres and bigha", () => {
    const { sqMeters, decimalAcres, bigha } = areaUnits(square);
    expect(decimalAcres).toBeCloseTo(sqMeters / 4046.8564224, 6);
    expect(bigha).toBeCloseTo(sqMeters / 1600, 6);
    // ~1.13 km² ≈ 279 decimal acres ≈ 705 bigha
    expect(decimalAcres).toBeGreaterThan(270);
    expect(bigha).toBeGreaterThan(690);
  });
});

describe("isPointInsideFence", () => {
  it("detects a point inside and outside", () => {
    expect(isPointInsideFence([24.365, 88.635], square)).toBe(true);
    expect(isPointInsideFence([24.40, 88.635], square)).toBe(false);
  });
});

describe("sanitizeFenceText", () => {
  it("strips markup characters that could reach Leaflet popups", () => {
    expect(sanitizeFenceText('<img src=x onerror="alert(1)">ধান')).toBe("img src=x onerror=alert(1)ধান");
  });
});

describe("parseFence", () => {
  const valid = {
    id: "f_1",
    name: "ধানক্ষেত",
    type: "plot",
    points: square,
    createdAt: 1,
    updatedAt: 2,
  };

  it("accepts a valid stored fence", () => {
    expect(parseFence(valid)?.name).toBe("ধানক্ষেত");
  });

  it("rejects malformed or out-of-country fences", () => {
    expect(parseFence(null)).toBeNull();
    expect(parseFence({ ...valid, points: [[1, 1], [2, 2]] })).toBeNull();
    expect(parseFence({ ...valid, type: "spaceship" })).toBeNull();
    expect(
      parseFence({ ...valid, points: [[10, 10], [10.1, 10.1], [10.2, 10.0]] })
    ).toBeNull();
  });

  it("falls back to a placeholder name and clamps the point count", () => {
    expect(parseFence({ ...valid, name: "" })?.name).toBe("নামবিহীন প্লট");
    const many = Array.from({ length: 200 }, (_, i) => [24.36 + i * 0.0001, 88.63] as [number, number]);
    expect(parseFence({ ...valid, points: many })?.points.length).toBe(100);
  });
});
