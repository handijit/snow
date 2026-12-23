import { afterEach, describe, expect, it, vi } from "vitest";

import { startScene } from "./support/scene";

const MAX_FLAKES = 260;
const MAX_PARTICLES = 260;

// Every frame is really simulated and painted; a slow machine needs longer than five seconds.
vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("memory", () => {
  it("draws a bounded number of things however large the page and long the play", () => {
    const scene = startScene({
      width: 2400,
      height: 1200,
      config: { density: 9, buildupSeconds: 4 },
    });
    scene.start();
    scene.addSurface(1, { x: 100, y: 300 });
    scene.advance(60);
    let most = 0;
    for (let round = 0; round < 8; round += 1) {
      scene.sweep([60, 296], [440, 296], 12);
      scene.send({ type: "throw" });
      scene.advance(4);
      // A ball is drawn as itself and its two shadows.
      const balls = scene.balls().length;
      most = Math.max(most, scene.drawings().length - balls * 3);
    }
    expect(most).toBeGreaterThan(MAX_FLAKES);
    expect(most).toBeLessThanOrEqual(MAX_FLAKES + MAX_PARTICLES);
    scene.advance(140, 48);
    expect(scene.drawings().length).toBeLessThanOrEqual(MAX_FLAKES);
  });
});
