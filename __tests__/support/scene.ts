import { vi } from "vitest";

import { startSnowWorker } from "../../lib/worker";
import { headOf } from "../../lib/shared/snow.constants";
import type {
  EngineConfig,
  SnowMessage,
  SnowPalette,
  SurfaceShape,
} from "../../lib/types/message.type";
import { asOffscreen, type Drawing, FakeCanvas } from "./canvas";
import { seedRandom } from "./random";

const PALETTE: SnowPalette = {
  flake: "#6090ff",
  snow: "#ffffff",
  shade: "#80a0ff",
  shadow: "#0a0f1e",
};
const DEPTH = 16;
const FRAME_MS = 16;
const SHADOW_SIZE = 160;
const MIST_SIZE = 128;

type SceneOptions = {
  width?: number;
  height?: number;
  config?: Partial<EngineConfig>;
  seed?: number;
  /** Milliseconds every reading of the clock takes: how slow the device is. */
  cost?: number;
};

const shapeOf = (
  width: number,
  extra: Partial<SurfaceShape> = {}
): SurfaceShape => ({
  width,
  ratio: 1,
  radiusLeft: 12,
  radiusRight: 12,
  overLeft: 9,
  overRight: 9,
  columns: width + 18,
  rows: headOf(DEPTH) + 28,
  ...extra,
});

/** Runs the real worker code against a stand-in worker scope, frame by frame. */
const startScene = ({
  width = 800,
  height = 600,
  config,
  seed = 1,
  cost = 0,
}: SceneOptions = {}) => {
  seedRandom(seed);
  let listener: (event: { data: SnowMessage }) => void = () => undefined;
  let frame: ((time: number) => void) | null = null;
  let now = 1000;
  let spent = 0;
  const clock = { cost };
  vi.stubGlobal("OffscreenCanvas", FakeCanvas);
  vi.stubGlobal(
    "addEventListener",
    (_type: string, handler: typeof listener) => (listener = handler)
  );
  vi.stubGlobal("requestAnimationFrame", (callback: typeof frame) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => (frame = null));
  vi.spyOn(performance, "now").mockImplementation(
    () => now + (spent += clock.cost)
  );

  startSnowWorker();
  const send = (message: SnowMessage): void => listener({ data: message });
  const stage = new FakeCanvas(width, height);

  const advance = (frames: number, interval = FRAME_MS): void => {
    for (let count = 0; count < frames; count += 1) {
      now += interval;
      spent = 0;
      const due = frame;
      frame = null;
      due?.(now);
    }
  };
  const start = (): void => {
    send({
      type: "start",
      canvas: asOffscreen(stage),
      palette: PALETTE,
      config: {
        density: 1,
        depth: DEPTH,
        buildupSeconds: 90,
        quality: 1,
        ...config,
      },
    });
    send({
      type: "resize",
      width,
      height,
      ratio: 1,
      columns: width,
      rows: height,
    });
    send({ type: "run", isRunning: true });
  };
  /** Puts a card on the stage and returns its canvas. */
  const addSurface = (
    id: number,
    place: { x: number; y: number; height?: number },
    shape = shapeOf(300)
  ): FakeCanvas => {
    const canvas = new FakeCanvas(1, 1);
    send({ type: "surface", id, canvas: asOffscreen(canvas), shape });
    send({ type: "layout", places: [{ id, height: 200, ...place }] });
    return canvas;
  };
  const point = (x: number, y: number, isOverControl = false): void =>
    send({ type: "pointer", x, y, isOverControl });
  /** Moves the pointer along a line, one frame per step. */
  const sweep = (
    from: [number, number],
    to: [number, number],
    steps = 40
  ): void => {
    for (let step = 0; step <= steps; step += 1) {
      const share = step / steps;
      point(
        from[0] + (to[0] - from[0]) * share,
        from[1] + (to[1] - from[1]) * share
      );
      advance(1);
    }
  };

  const drawings = (): Drawing[] => stage.context.drawings;
  const balls = (): Drawing[] => drawings().filter(({ source }) => source);
  const mists = (): Drawing[] =>
    drawings().filter(({ image }) => image.width === MIST_SIZE);
  /** Everything that is not a ball, its shadow or debris: true before the first throw. */
  const flakes = (): Drawing[] =>
    drawings().filter(
      ({ image, source }) => !source && image.width !== SHADOW_SIZE
    );

  return {
    addSurface,
    advance,
    balls,
    clock,
    drawings,
    flakes,
    isScheduled: () => frame !== null,
    mists,
    point,
    send,
    stage,
    start,
    sweep,
  };
};

/** Opaque pixels of a surface's picture between two columns: how much snow is seen there. */
const snowIn = (canvas: FakeCanvas, from = 0, to = canvas.width): number => {
  const { image } = canvas.context;
  if (!image) return 0;
  let count = 0;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = from; x < to; x += 1) {
      if (image.data[(y * image.width + x) * 4 + 3] > 128) count += 1;
    }
  }
  return count;
};

export { PALETTE, shapeOf, snowIn, startScene };
