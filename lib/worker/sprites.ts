import type { SnowPalette } from "../types/message.type";
import { paintLump } from "./ball-painter";
import { contextOf, createCanvas } from "./canvas.helper";
import { mix, randomBetween, TAU } from "./math.helper";
import type { Noise } from "./noise";
import { IDENTITY } from "./rotation.helper";

const CRYSTAL_COUNT = 12;
const CRYSTAL_SIZES = [12, 18, 28, 44, 72] as const;
const GRAIN_COUNT = 4;
const CHUNK_COUNT = 8;
const CHUNK_RADIUS = 36;

type Crystal = {
  /** A plate is a filled hexagon with short arms; the others are stars. */
  isPlate: boolean;
  core: number;
  spread: number;
  branches: { at: number; reach: number }[];
};

type Sprites = {
  /** Every crystal, once per size in `CRYSTAL_SIZES`. */
  crystals: OffscreenCanvas[][];
  grains: OffscreenCanvas[];
  chunks: OffscreenCanvas[];
  mist: OffscreenCanvas;
  shadow: OffscreenCanvas;
};

const createCrystal = (): Crystal => {
  const isPlate = Math.random() < 0.3;
  const count = isPlate ? 2 : 3 + Math.floor(Math.random() * 3);
  return {
    isPlate,
    core: isPlate ? randomBetween(0.2, 0.3) : randomBetween(0.06, 0.14),
    spread: randomBetween(0.95, 1.12),
    branches: Array.from({ length: count }, (_, index) => ({
      at: mix(isPlate ? 0.6 : 0.3, 0.86, index / (count - 1)),
      reach: randomBetween(0.12, 0.3) * (1.1 - index / (count * 1.6)),
    })),
  };
};

const drawCrystal = (
  { isPlate, core, spread, branches }: Crystal,
  size: number,
  color: string
): OffscreenCanvas => {
  const canvas = createCanvas(size, size);
  const context = contextOf(canvas);
  const reach = size * 0.48;
  // Fine branches blur into a blot on a small flake.
  const isDetailed = size >= 24;
  const drawn = isDetailed ? branches : branches.slice(0, 2);
  context.translate(size / 2, size / 2);
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineCap = "round";
  for (let arm = 0; arm < 6; arm += 1) {
    context.lineWidth = Math.max(1, size * 0.045);
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(0, -reach * 0.97);
    context.stroke();
    context.lineWidth = Math.max(0.8, size * 0.032);
    context.beginPath();
    for (const branch of drawn) {
      const y = -reach * branch.at;
      const length = reach * branch.reach * (isDetailed ? 1 : 1.3);
      for (const side of [-1, 1]) {
        context.moveTo(0, y);
        context.lineTo(
          Math.sin(spread) * length * side,
          y - Math.cos(spread) * length
        );
      }
    }
    context.stroke();
    context.rotate(TAU / 6);
  }
  context.beginPath();
  for (let side = 0; side < 6; side += 1) {
    const angle = (side / 6) * TAU + Math.PI / 6;
    const distance = reach * core * 1.4;
    context.lineTo(Math.cos(angle) * distance, Math.sin(angle) * distance);
  }
  context.closePath();
  context.globalAlpha = isPlate ? 0.55 : 0.9;
  context.fill();
  context.globalAlpha = 1;
  if (isPlate) context.stroke();
  return canvas;
};

const createGrain = (size: number, color: string): OffscreenCanvas => {
  const canvas = createCanvas(size, size);
  const context = contextOf(canvas);
  context.fillStyle = color;
  context.beginPath();
  for (let corner = 0; corner < 7; corner += 1) {
    const angle = (corner / 7) * TAU;
    const reach = size * randomBetween(0.36, 0.49);
    context.lineTo(
      size / 2 + Math.cos(angle) * reach,
      size / 2 + Math.sin(angle) * reach
    );
  }
  context.fill();
  return canvas;
};

/** A soft round spot that fades out before its square ends. */
const createSpot = (
  size: number,
  strength: number,
  color: string
): OffscreenCanvas => {
  const canvas = createCanvas(size, size);
  const context = contextOf(canvas);
  const middle = size / 2;
  const gradient = context.createRadialGradient(
    middle,
    middle,
    0,
    middle,
    middle,
    middle
  );
  const floor = Math.exp(-3.6);
  for (let step = 0; step <= 10; step += 1) {
    const falloff = (Math.exp(-((step / 10) ** 2) * 3.6) - floor) / (1 - floor);
    const alpha = Math.round(strength * falloff * 255);
    gradient.addColorStop(
      step / 10,
      `${color}${alpha.toString(16).padStart(2, "0")}`
    );
  }
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return canvas;
};

const createSprites = (noise: Noise, palette: SnowPalette): Sprites => ({
  crystals: Array.from({ length: CRYSTAL_COUNT }, () => {
    const crystal = createCrystal();
    return CRYSTAL_SIZES.map((size) =>
      drawCrystal(crystal, size, palette.flake)
    );
  }),
  grains: Array.from({ length: GRAIN_COUNT }, () =>
    createGrain(12, palette.flake)
  ),
  chunks: Array.from({ length: CHUNK_COUNT }, (_, index) => {
    const canvas = createCanvas(1, 1);
    paintLump(canvas, noise, palette, {
      radius: CHUNK_RADIUS,
      turn: IDENTITY,
      lumpiness: 0.36,
      seed: index * 3.7,
    });
    return canvas;
  }),
  mist: createSpot(128, 0.5, palette.flake),
  shadow: createSpot(160, 1, palette.shadow),
});

export type { Sprites };
export {
  CHUNK_COUNT,
  CHUNK_RADIUS,
  createSprites,
  CRYSTAL_COUNT,
  CRYSTAL_SIZES,
  GRAIN_COUNT,
};
