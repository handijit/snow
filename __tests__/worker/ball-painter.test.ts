import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createBallPainter } from "../../lib/worker/ball-painter";
import { Noise } from "../../lib/worker/noise";
import { IDENTITY } from "../../lib/worker/rotation.helper";
import { FakeCanvas, FakeGl } from "../support/canvas";
import { seedRandom } from "../support/random";
import { PALETTE } from "../support/scene";

const BALL = { radius: 40, turn: IDENTITY };

beforeEach(() => {
  seedRandom(2);
  vi.stubGlobal("OffscreenCanvas", FakeCanvas);
});

afterEach(() => {
  FakeCanvas.gl = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("createBallPainter", () => {
  it("paints on the graphics card with the palette's colours", () => {
    const gl = new FakeGl();
    FakeCanvas.gl = gl;
    const paint = createBallPainter(new Noise(), PALETTE);
    const picture = paint(BALL, 2);
    expect(gl.draws).toBe(1);
    expect(gl.uniforms.get("snow")).toEqual([1, 1, 1]);
    expect(picture.size).toBeCloseTo(89.6);
    expect(picture.source).toBe(180);
    expect(picture.image.width).toBe(192);
    paint(BALL, 2);
    expect(gl.viewports).toEqual([
      [0, 12, 180, 180],
      [0, 12, 180, 180],
    ]);
  });

  it.each([
    ["there is no graphics card", null],
    ["a shader cannot be made", new FakeGl({ shader: true })],
    ["the shaders do not link", new FakeGl({ link: true })],
  ])("paints on the processor when %s", (_reason, gl) => {
    FakeCanvas.gl = gl;
    const { image, source, size } = createBallPainter(new Noise(), PALETTE)(
      BALL,
      1
    );
    const { data } = (image as unknown as FakeCanvas).context.image!;
    const middle = Math.floor(source / 2) * (source + 1) * 4;
    expect(data[middle + 3]).toBe(255);
    expect(data[3]).toBe(0);
    // Lit from the upper left.
    const at = (share: number) => {
      const place = Math.floor(source * share);
      return data[(place * source + place) * 4];
    };
    expect(at(0.3)).toBeGreaterThan(at(0.7));
    expect(size).toBe(source);
  });

  it("goes on with the processor when the graphics card is lost", () => {
    const gl = new FakeGl();
    FakeCanvas.gl = gl;
    const paint = createBallPainter(new Noise(), PALETTE);
    gl.isLost = true;
    const { source, size } = paint({ ...BALL, radius: 90 }, 1);
    expect(gl.draws).toBe(0);
    // A big ball is painted small and scaled up.
    expect(size).toBeCloseTo(source * 1.5);
  });
});
