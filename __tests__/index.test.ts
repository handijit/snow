import { describe, expect, it } from "vitest";

import * as page from "../lib";
import * as season from "../lib/season";
import * as worker from "../lib/worker";

describe("public surface", () => {
  it("exports exactly these names", () => {
    expect(Object.keys(page).sort()).toEqual(["createSnow", "isInSeason"]);
    expect(Object.keys(season)).toEqual(["isInSeason"]);
    expect(season.isInSeason).toBe(page.isInSeason);
    expect(Object.keys(worker)).toEqual(["startSnowWorker"]);
  });

  it("loads in a process without a page", () => {
    expect(typeof document).toBe("undefined");
  });
});
