import { describe, expect, it } from "vitest";

import { isInSeason } from "../lib";

const WINTER = { start: "12-15", end: "01-05", timeZone: "Europe/Istanbul" };

describe("isInSeason", () => {
  it.each([
    ["2026-12-14T20:59:59Z", false],
    ["2026-12-14T21:00:00Z", true],
    ["2026-12-31T23:00:00Z", true],
    ["2027-01-05T20:59:59Z", true],
    ["2027-01-05T21:00:00Z", false],
    ["2027-07-01T00:00:00Z", false],
  ])("crosses the new year in the given time zone: %s", (moment, expected) => {
    expect(isInSeason(WINTER, new Date(moment))).toBe(expected);
  });

  it("reads a season inside one year", () => {
    const spring = { start: "03-01", end: "05-31", timeZone: "UTC" };
    expect(isInSeason(spring, new Date("2026-04-10"))).toBe(true);
    expect(isInSeason(spring, new Date("2026-02-28"))).toBe(false);
    expect(isInSeason(spring, new Date("2026-06-01"))).toBe(false);
  });

  it("takes this moment on the device's calendar by default", () => {
    expect(isInSeason({ start: "01-01", end: "12-31" })).toBe(true);
  });

  it.each(["1-5", "13-01", "00-10", "12-32", "aralık"])(
    "refuses %s as a day",
    (day) => {
      expect(() => isInSeason({ start: "12-15", end: day })).toThrow(
        `isInSeason: expected a day as "MM-DD", received "${day}"`
      );
    }
  );
});
