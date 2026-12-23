import { afterEach, describe, expect, it, vi } from "vitest";

import { asOffscreen, FakeCanvas } from "../support/canvas";
import { shapeOf, snowIn, startScene } from "../support/scene";

// Every frame is really simulated and painted; a slow machine needs longer than five seconds.
vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("settled snow", () => {
  it("builds up over time and never past its headroom", () => {
    const scene = startScene({ config: { buildupSeconds: 18 } });
    scene.start();
    const canvas = scene.addSurface(1, { x: 100, y: 300 });
    scene.advance(60);
    const early = snowIn(canvas);
    scene.advance(600);
    const late = snowIn(canvas);
    expect(early).toBeGreaterThan(0);
    expect(late).toBeGreaterThan(early * 1.5);
    scene.advance(1800);
    const { image } = canvas.context;
    const firstRow = image!.data.subarray(0, image!.width * 4);
    expect(firstRow.every((value) => value === 0)).toBe(true);
  });

  it("lies on a card seen late as if it had snowed there all along", () => {
    const scene = startScene();
    scene.start();
    scene.advance(4000);
    const canvas = scene.addSurface(1, { x: 100, y: 300 });
    scene.advance(2);
    expect(snowIn(canvas)).toBeGreaterThan(1000);
  });

  it("keeps its load when the card changes size", () => {
    const scene = startScene();
    scene.start();
    const canvas = scene.addSurface(1, { x: 100, y: 300 });
    scene.advance(3000);
    const before = snowIn(canvas) / canvas.width;
    const shape = shapeOf(500, { radiusLeft: 0, radiusRight: 0, overLeft: 0 });
    scene.send({ type: "surface", id: 1, shape });
    scene.send({
      type: "layout",
      places: [{ id: 1, x: 100, y: 300, height: 200 }],
    });
    scene.advance(2);
    expect(canvas.width).toBe(518);
    expect(snowIn(canvas) / canvas.width).toBeGreaterThan(before * 0.6);
  });

  it("ignores surfaces it does not know and forgets the ones it is told to", () => {
    const scene = startScene();
    scene.start();
    scene.send({ type: "surface", id: 9, shape: shapeOf(300) });
    const canvas = scene.addSurface(1, { x: 100, y: 300 });
    scene.send({ type: "forget", id: 1 });
    scene.send({
      type: "layout",
      places: [{ id: 1, x: 100, y: 300, height: 200 }],
    });
    scene.advance(300);
    expect(canvas.context.puts).toBe(0);
  });

  it("paints every card in the end on a device that is always late", () => {
    const scene = startScene({ cost: 2 });
    scene.start();
    const canvases = [1, 2, 3].map((id) => {
      const canvas = new FakeCanvas(1, 1);
      scene.send({
        type: "surface",
        id,
        canvas: asOffscreen(canvas),
        shape: shapeOf(300),
      });
      return canvas;
    });
    scene.send({
      type: "layout",
      places: [1, 2, 3].map((id) => ({ id, x: 100, y: id * 150, height: 90 })),
    });
    scene.advance(1);
    expect(canvases[2].context.puts).toBe(0);
    scene.advance(120);
    for (const canvas of canvases)
      expect(snowIn(canvas, 0, 318)).toBeGreaterThan(0);
  });

  it("hides far flakes behind the card", () => {
    const scene = startScene({ seed: 3 });
    scene.start();
    scene.advance(1);
    const open = scene.flakes().length;
    scene.addSurface(1, { x: 0, y: 40, height: 560 }, shapeOf(800));
    scene.advance(1);
    expect(scene.flakes().length).toBeLessThan(open);
  });
});
