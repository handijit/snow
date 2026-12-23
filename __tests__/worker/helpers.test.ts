import { afterEach, describe, expect, it, vi } from "vitest";

import { stir, windAt } from "../../lib/worker/bodies";
import { parseColor } from "../../lib/worker/canvas.helper";
import { Noise } from "../../lib/worker/noise";
import { IDENTITY, rotate } from "../../lib/worker/rotation.helper";
import { seedRandom } from "../support/random";

afterEach(() => vi.restoreAllMocks());

describe("Noise", () => {
  it("stays within its range and its slope matches its values", () => {
    seedRandom(1);
    const noise = new Noise();
    const step = 1e-3;
    for (let i = 0; i < 200; i += 1) {
      const point = [i * 0.37, i * 0.21, -i * 0.13] as const;
      const value = noise.sample(...point);
      const { x, y, z } = noise;
      expect(Math.abs(value)).toBeLessThanOrEqual(1);
      const [px, py, pz] = point;
      expect((noise.sample(px + step, py, pz) - value) / step).toBeCloseTo(
        x,
        1
      );
      expect((noise.sample(px, py + step, pz) - value) / step).toBeCloseTo(
        y,
        1
      );
      expect((noise.sample(px, py, pz + step) - value) / step).toBeCloseTo(
        z,
        1
      );
    }
  });
});

describe("rotate", () => {
  it("turns around an axis", () => {
    const [a, b, , c, d] = rotate(IDENTITY, [0, 0, Math.PI / 2]);
    expect(a).toBeCloseTo(0);
    expect(b).toBeCloseTo(-1);
    expect(c).toBeCloseTo(1);
    expect(d).toBeCloseTo(0);
  });

  it("keeps the matrix for no turn and its rows at unit length after many", () => {
    expect(rotate(IDENTITY, [0, 0, 0])).toBe(IDENTITY);
    let matrix = IDENTITY;
    for (let i = 0; i < 5000; i += 1) matrix = rotate(matrix, [0.1, 0.2, 0.05]);
    expect(Math.hypot(...matrix.slice(0, 3))).toBeCloseTo(1, 10);
  });
});

describe("air", () => {
  it("lets a stronger or opposite pull win and a weaker one die down", () => {
    expect(stir(10, 100, 0.5)).toBe(55);
    expect(stir(100, -10, 0.5)).toBe(45);
    expect(stir(100, 10, 0.5)).toBe(100);
  });

  it("never blows harder than a breeze", () => {
    for (let clock = 0; clock < 600; clock += 1)
      expect(Math.abs(windAt(clock * 3, clock, clock))).toBeLessThan(76);
  });
});

describe("parseColor", () => {
  it("reads red, green and blue", () => {
    expect(parseColor("#0a80ff")).toEqual([10, 128, 255]);
  });
});
