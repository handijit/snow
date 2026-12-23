import { afterEach, describe, expect, it, vi } from "vitest";

import { snowIn, startScene } from "../support/scene";

const centerOf = ([x, y, width, height]: number[]) => [
  x + width / 2,
  y + height / 2,
];

// Every frame is really simulated and painted; a slow machine needs longer than five seconds.
vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("snowball", () => {
  const withSnow = () => {
    const scene = startScene({ config: { buildupSeconds: 10 } });
    scene.start();
    const canvas = scene.addSurface(1, { x: 100, y: 300 });
    scene.advance(400);
    return { ...scene, canvas };
  };

  it("grows from the snow the pointer sweeps and leaves the card bare there", () => {
    const { canvas, sweep, balls } = withSnow();
    const before = snowIn(canvas, 100, 200);
    sweep([60, 296], [440, 296]);
    expect(snowIn(canvas, 100, 200)).toBeLessThan(before / 2);
    expect(balls()).toHaveLength(1);
    expect(balls()[0].target[2]).toBeGreaterThan(15);
  });

  it("rests in the pointer's hand and fades over a control", () => {
    const { sweep, balls, point, advance } = withSnow();
    sweep([60, 296], [440, 296]);
    point(500, 200, true);
    advance(90);
    const [ball] = balls();
    expect(centerOf(ball.target)[0]).toBeCloseTo(500, 0);
    expect(ball.alpha).toBeCloseTo(0.3, 1);
  });

  it("falls when thrown and bursts on the bottom of the page", () => {
    const { sweep, balls, send, advance, mists } = withSnow();
    sweep([60, 296], [440, 296]);
    sweep([440, 296], [600, 200], 6);
    advance(30);
    send({ type: "throw" });
    advance(1);
    const [, startY] = centerOf(balls()[0].target);
    advance(12);
    expect(centerOf(balls()[0].target)[1]).toBeGreaterThan(startY);
    advance(40);
    expect(balls()).toHaveLength(0);
    expect(mists().length).toBeGreaterThan(0);
    advance(500);
    expect(mists()).toHaveLength(0);
  });

  it("leaves a heap where it lands on a card", () => {
    const { canvas, sweep, balls, send, advance, point } = withSnow();
    sweep([60, 296], [440, 296]);
    const swept = snowIn(canvas);
    point(250, 120);
    advance(60);
    send({ type: "throw" });
    advance(60);
    expect(balls()).toHaveLength(0);
    expect(snowIn(canvas)).toBeGreaterThan(swept);
  });

  it("is gone when it flies out at the side", () => {
    const { sweep, balls, send, advance, mists } = withSnow();
    sweep([60, 296], [440, 296]);
    sweep([440, 296], [790, 60], 5);
    send({ type: "throw" });
    advance(40);
    expect(balls()).toHaveLength(0);
    expect(mists()).toHaveLength(0);
  });

  it("drops by itself when the pointer rests or leaves the page", () => {
    const { sweep, balls, advance, send } = withSnow();
    sweep([60, 296], [440, 296]);
    advance(400);
    expect(balls()).toHaveLength(0);
    advance(400);
    sweep([60, 296], [440, 296]);
    expect(balls()).toHaveLength(1);
    send({ type: "leave" });
    advance(80);
    expect(balls()).toHaveLength(0);
  });

  it("throws nothing from an empty hand", () => {
    const scene = startScene();
    scene.start();
    scene.point(400, 300);
    scene.send({ type: "throw" });
    scene.advance(1);
    expect(scene.balls()).toHaveLength(0);
  });

  it("drags the flakes along with the pointer", () => {
    const still = startScene({ seed: 7 });
    still.start();
    still.advance(30);
    const meanX = (scene: typeof still): number => {
      const xs = scene
        .flakes()
        .map(({ transform, target }) => transform[4] || target[0]);
      return xs.reduce((total, x) => total + x, 0) / xs.length;
    };
    const calm = meanX(still);
    const stirred = startScene({ seed: 7 });
    stirred.start();
    stirred.sweep([200, 300], [600, 300], 29);
    expect(meanX(stirred)).toBeGreaterThan(calm);
  });
});
