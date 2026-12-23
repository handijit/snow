import { afterEach, describe, expect, it, vi } from "vitest";

import { FakeCanvas } from "../support/canvas";
import { PALETTE, startScene } from "../support/scene";

// Every frame is really simulated and painted; a slow machine needs longer than five seconds.
vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  FakeCanvas.has2d = true;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("snowfall", () => {
  it("ignores messages before the start", () => {
    const scene = startScene();
    scene.send({ type: "run", isRunning: true });
    expect(scene.isScheduled()).toBe(false);
  });

  it("draws as many flakes as the area and the density ask for", () => {
    const scene = startScene();
    scene.start();
    scene.advance(1);
    expect(scene.flakes()).toHaveLength(Math.round((800 * 600) / 4600));

    const thin = startScene({ config: { density: 0.5 } });
    thin.start();
    thin.advance(1);
    expect(thin.flakes()).toHaveLength(Math.round((800 * 600) / 9200));
  });

  it("follows the size of the page", () => {
    const scene = startScene();
    scene.start();
    scene.send({
      type: "resize",
      width: 400,
      height: 300,
      ratio: 2,
      columns: 800,
      rows: 600,
    });
    scene.advance(1);
    expect(scene.flakes()).toHaveLength(Math.round((400 * 300) / 4600));
    expect([scene.stage.width, scene.stage.height]).toEqual([800, 600]);
  });

  it("keeps its flakes on the page for a minute", () => {
    const scene = startScene({ width: 300, height: 400, seed: 4 });
    scene.start();
    scene.advance(3600);
    const crystals = scene.flakes().filter(({ transform }) => transform[4]);
    expect(crystals.length).toBeGreaterThan(0);
    for (const { transform } of crystals) {
      expect(transform[4]).toBeGreaterThanOrEqual(-20);
      expect(transform[4]).toBeLessThanOrEqual(320);
      expect(transform[5]).toBeLessThanOrEqual(414);
    }
  });

  it("stops and goes on when the page is hidden and shown", () => {
    const scene = startScene();
    scene.start();
    scene.send({ type: "run", isRunning: false });
    expect(scene.isScheduled()).toBe(false);
    scene.send({ type: "run", isRunning: true });
    expect(scene.isScheduled()).toBe(true);
  });

  it("skips frames that come faster than snow needs", () => {
    const scene = startScene();
    scene.start();
    scene.advance(1, 8);
    expect(scene.drawings()).toHaveLength(0);
    scene.advance(1, 8);
    expect(scene.drawings().length).toBeGreaterThan(0);
  });

  it("drops flakes on a slow device and brings them back when it recovers", () => {
    const scene = startScene();
    scene.start();
    scene.advance(1);
    const full = scene.flakes().length;
    scene.clock.cost = 20;
    scene.advance(240);
    const reduced = scene.flakes().length;
    expect(reduced).toBeLessThan(full * 0.7);
    scene.clock.cost = 0;
    scene.advance(1800);
    expect(scene.flakes()).toHaveLength(full);
  });

  it("leaves the number of flakes alone when the device just keeps up", () => {
    const scene = startScene({ config: { quality: 0.5 } });
    scene.start();
    scene.advance(1);
    const count = scene.flakes().length;
    scene.advance(300, 24);
    expect(scene.flakes()).toHaveLength(count);
  });

  it("repaints everything in another palette", () => {
    const scene = startScene();
    scene.start();
    const canvas = scene.addSurface(1, { x: 100, y: 300 });
    scene.advance(1200);
    const before = scene.flakes()[0].image;
    const { puts } = canvas.context;
    scene.send({
      type: "palette",
      palette: { ...PALETTE, flake: "#ff0000" },
    });
    scene.advance(1);
    const after = scene.flakes()[0].image;
    expect(after).not.toBe(before);
    expect(after.context.fills[0].color).toBe("#ff0000");
    expect(canvas.context.puts).toBeGreaterThan(puts);
  });

  it("says so when the browser gives no canvas to draw on", () => {
    FakeCanvas.has2d = false;
    const scene = startScene();
    expect(() => scene.start()).toThrow("snow: the browser gave no 2D canvas");
  });
});
