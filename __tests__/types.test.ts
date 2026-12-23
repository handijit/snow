import { describe, expectTypeOf, it } from "vitest";

import {
  createSnow,
  isInSeason,
  type Season,
  type SnowHandle,
  type SnowOptions,
  type SnowPalette,
} from "../lib";
import { startSnowWorker } from "../lib/worker";

describe("types", () => {
  it("keep the public contract", () => {
    expectTypeOf(createSnow).parameters.toEqualTypeOf<[SnowOptions]>();
    expectTypeOf(createSnow).returns.toEqualTypeOf<SnowHandle | null>();
    expectTypeOf(isInSeason).parameters.toEqualTypeOf<
      [Season, (Date | undefined)?]
    >();
    expectTypeOf(isInSeason).returns.toBeBoolean();
    expectTypeOf(startSnowWorker).toEqualTypeOf<() => void>();
    expectTypeOf<SnowPalette["flake"]>().toBeString();
  });
});
