import { HEADROOM, headOf } from "../shared/snow.constants";
import type { SnowPalette, SurfaceShape } from "../types/message.type";
import { LIGHT } from "./ball-painter";
import { contextOf, parseColor } from "./canvas.helper";
import { clamp, mix, randomBetween, smooth, sum } from "./math.helper";
import { type Noise, type Relief, RELIEF_SIZE } from "./noise";

/** Width of one column of the height field, in CSS pixels. */
const COLUMN = 3;
/** Columns repainted together. */
const TILE = 32;
/** The steepest slope snow keeps before it slides. */
const REPOSE_SLOPE = 1.35;
/** A column that can never hold this much stays bare: the rounded corner of a card. */
const MIN_CAP = 0.5;
/** The share of its full load a surface can have when it is first seen. */
const MAX_FIRST_LOAD = 0.8;

/** The snow on one element: a row of columns, each with its height above the element's edge. */
type Surface = SurfaceShape & {
  canvas: OffscreenCanvas;
  context: OffscreenCanvasRenderingContext2D;
  image: ImageData;
  depth: number;
  /** Place on the stage: the element's corner and height, and the first column. */
  x: number;
  y: number;
  height: number;
  left: number;
  /** Width covered by the columns, and the distance between two of them. */
  total: number;
  step: number;
  /** Per column: how far the element's edge is below its top, the height snow builds up to by itself, the height it can never pass, how far it hangs over the edge. */
  base: Float32Array;
  cap: Float32Array;
  limit: Float32Array;
  drape: Float32Array;
  /** Per column: the height now and the height last painted. */
  snow: Float32Array;
  painted: Float32Array;
  /** Snow the surface holds when full, and snow due but not yet fallen, as areas. */
  capacity: number;
  pending: number;
  /** Where in the relief this surface's grain starts. */
  texture: number;
};

/** How far a rounded corner has dropped at a distance from the element's side. */
const cornerDrop = (distance: number, radius: number): number => {
  if (distance >= radius) return 0;
  const inset = radius - Math.max(0, distance);
  return radius - Math.sqrt(radius ** 2 - inset ** 2);
};

const soften = (values: Float32Array): void => {
  let previous = values[0];
  for (let i = 1; i < values.length - 1; i += 1) {
    const current = values[i];
    values[i] = (previous + current * 2 + values[i + 1]) / 4;
    previous = current;
  }
};

/** Alternating rises and dips, so no two cards carry the same drift. */
const createDunes = (count: number, step: number): Float32Array => {
  const values = new Float32Array(count);
  let isPeak = Math.random() < 0.5;
  const nextHeight = (): number => {
    isPeak = !isPeak;
    return isPeak ? randomBetween(1.02, 1.5) : randomBetween(0.5, 0.85);
  };
  let from = nextHeight();
  let to = nextHeight();
  let start = -randomBetween(0, 20);
  let span = randomBetween(26, 84);
  for (let i = 0; i < count; i += 1) {
    const x = i * step;
    if (x > start + span) {
      start += span;
      span = randomBetween(26, 84);
      from = to;
      to = nextHeight();
    }
    values[i] = mix(from, to, smooth((x - start) / span));
  }
  soften(values);
  soften(values);
  return values;
};

/** How the snow thins out towards a side of the element. */
const roundOff = (share: number): number =>
  share <= 0 ? 0 : (1 - (1 - Math.min(1, share)) ** 2.2) ** 0.72;

/** The distance from the side at which snow starts: past a square corner, inside a round one. */
const endOf = (radius: number, over: number): number =>
  mix(-Math.min(over, 4.5), radius * 0.16, Math.min(1, radius / 10));

type SurfaceOptions = {
  canvas: OffscreenCanvas;
  shape: SurfaceShape;
  depth: number;
  noise: Noise;
  /** Share of the full load to start with. */
  load: number;
};

const createSurface = ({
  canvas,
  shape,
  depth,
  noise,
  load,
}: SurfaceOptions): Surface => {
  const { width, overLeft, overRight, radiusLeft, radiusRight } = shape;
  const total = width + overLeft + overRight;
  const count = Math.floor(total / COLUMN) + 1;
  const step = total / (count - 1);
  const seed = randomBetween(0, 32);
  const base = new Float32Array(count);
  const cap = new Float32Array(count);
  const limit = new Float32Array(count);
  const drape = new Float32Array(count);
  const dunes = createDunes(count, step);
  const leftEnd = endOf(radiusLeft, overLeft);
  const rightEnd = endOf(radiusRight, overRight);
  const leftSpan = Math.min(
    width / 2,
    randomBetween(22, 40) + radiusLeft * 0.4
  );
  const rightSpan = Math.min(
    width / 2,
    randomBetween(22, 40) + radiusRight * 0.4
  );
  for (let i = 0; i < count; i += 1) {
    const x = i * step - overLeft;
    base[i] = Math.max(
      x < 0 ? 0 : cornerDrop(x, radiusLeft),
      x > width ? 0 : cornerDrop(width - x, radiusRight)
    );
    const taper =
      roundOff((x - leftEnd) / leftSpan) *
      roundOff((width - x - rightEnd) / rightSpan);
    const ripple =
      noise.sample(x / 11 + seed, 8.5, seed) * 0.07 +
      noise.sample(x / 5 + seed, 2.5, seed) * 0.03;
    cap[i] = depth * taper * (dunes[i] + ripple);
    limit[i] = depth * taper * (HEADROOM - 0.2);
    const hang =
      0.14 +
      Math.max(0, noise.sample(x / 44 + seed, 14.5, seed) + 0.25) * 0.42 +
      noise.sample(x / 17 + seed, 20.5, seed) * 0.15 +
      noise.sample(x / 6 + seed, 26.5, seed) * 0.09;
    drape[i] = depth * taper * clamp(hang, 0.03, 0.8);
  }
  canvas.width = shape.columns;
  canvas.height = shape.rows;
  const context = contextOf(canvas);
  return {
    ...shape,
    canvas,
    context,
    image: context.createImageData(shape.columns, shape.rows),
    depth,
    x: 0,
    y: 0,
    height: 0,
    left: 0,
    total,
    step,
    base,
    cap,
    limit,
    drape,
    snow: cap.map((value) => value * Math.min(load, MAX_FIRST_LOAD)),
    painted: new Float32Array(count).fill(-1),
    capacity: Math.max(1, sum(cap) * step),
    pending: 0,
    texture: Math.floor(Math.random() * RELIEF_SIZE),
  };
};

/** The share of its full load a surface carries, 0 to 1. */
const loadOf = ({ snow, step, capacity }: Surface): number =>
  Math.min(1, (sum(snow) * step) / capacity);

/** Lets steep snow slide and drops the snow that is due since the last frame. */
const settleSnow = (
  surface: Surface,
  seconds: number,
  buildupSeconds: number
): void => {
  const { snow, cap, step } = surface;
  const last = snow.length - 1;
  const steepest = REPOSE_SLOPE * step;
  for (let i = 0; i < last; i += 1) {
    const difference = snow[i] - snow[i + 1];
    const excess = Math.abs(difference) - steepest;
    if (excess <= 0 || cap[i] <= MIN_CAP || cap[i + 1] <= MIN_CAP) continue;
    const moved = Math.sign(difference) * excess * 0.4;
    snow[i] -= moved;
    snow[i + 1] += moved;
  }
  surface.pending += ((surface.capacity * 1.5) / buildupSeconds) * seconds;
  while (surface.pending > 0) {
    const area = randomBetween(0.6, 3.6);
    surface.pending -= area;
    const center = Math.floor(Math.random() * (last + 1));
    const spread = randomBetween(1, 3);
    const peak =
      (area * (last + 1) * cap[center]) / (surface.capacity * spread * 1.77);
    const from = Math.max(0, Math.floor(center - spread * 2));
    const to = Math.min(last, Math.ceil(center + spread * 2));
    for (let i = from; i <= to; i += 1) {
      // The fuller a column, the less of the falling snow stays on it.
      const room = 1 - snow[i] / Math.max(cap[i], 0.01);
      if (room <= 0) continue;
      snow[i] +=
        peak * Math.sqrt(room) * Math.exp(-(((i - center) / spread) ** 2));
    }
  }
};

type Deposit = {
  x: number;
  area: number;
  spread: number;
  /** Unevenness of the heap, 0 to 1. */
  roughness: number;
};

const depositSnow = (
  { snow, limit, step, left }: Surface,
  { x, area, spread, roughness }: Deposit
): void => {
  const center = (x - left) / step;
  const reach = (spread * 2.2) / step;
  const peak = area / (spread * 1.77);
  const from = Math.max(0, Math.floor(center - reach));
  const to = Math.min(snow.length - 1, Math.ceil(center + reach));
  for (let i = from; i <= to; i += 1) {
    const room = limit[i] - snow[i];
    if (room <= 0) continue;
    const offset = ((i - center) * step) / spread;
    const added =
      peak *
      Math.exp(-offset * offset) *
      (1 + randomBetween(-roughness, roughness));
    snow[i] += room * (1 - Math.exp(-added / limit[i]));
  }
};

const columnAt = ({ snow, step, left }: Surface, x: number): number =>
  clamp(Math.round((x - left) / step), 0, snow.length - 1);

/** The height of the snow's upper edge on the stage. */
const topAt = (surface: Surface, x: number): number => {
  const column = columnAt(surface, x);
  return surface.y + surface.base[column] - surface.snow[column];
};

/** Cuts a circle out of the snow and returns the area removed. */
const carveSnow = (
  { snow, base, step, left, y }: Surface,
  px: number,
  py: number,
  radius: number
): number => {
  let removed = 0;
  const from = Math.max(0, Math.ceil((px - radius - left) / step));
  const to = Math.min(snow.length - 1, Math.floor((px + radius - left) / step));
  for (let i = from; i <= to; i += 1) {
    const offset = left + i * step - px;
    const half = Math.sqrt(Math.max(0, radius * radius - offset * offset));
    const ground = y + base[i];
    const isMissed = py + half < ground - snow[i] || py - half > ground + 4;
    const kept = Math.max(0, ground - (py + half));
    if (isMissed || kept >= snow[i]) continue;
    removed += (snow[i] - kept) * step;
    snow[i] = kept;
  }
  return removed;
};

/** Whether something falling from one height to another reaches the snow at `x`. */
const isLanding = (
  surface: Surface,
  x: number,
  fromY: number,
  toY: number
): boolean => {
  if (x < surface.left || x > surface.left + surface.total) return false;
  const column = columnAt(surface, x);
  if (surface.cap[column] <= MIN_CAP) return false;
  const ground = surface.y + surface.base[column];
  return fromY <= ground + 1 && toY >= ground - surface.snow[column];
};

const isTileDirty = (
  { snow, painted }: Surface,
  from: number,
  to: number
): boolean => {
  for (let i = from; i <= to; i += 1) {
    if (Math.abs(snow[i] - painted[i]) > 0.4) return true;
  }
  return false;
};

/** Paints the columns from `from` to `to`, lit from the upper left. */
const paintTile = (
  surface: Surface,
  from: number,
  to: number,
  relief: Relief,
  palette: SnowPalette
): void => {
  const { snow, painted, base, drape, step, image, texture } = surface;
  const { columns, rows, ratio, depth } = surface;
  const { value, slopeX, slopeY, grain } = relief;
  const light = parseColor(palette.snow);
  const shade = parseColor(palette.shade);
  const head = headOf(depth);
  const pixels = image.data;
  const last = snow.length - 1;
  const firstColumn = Math.max(0, Math.floor((from - 2) * step * ratio));
  const endColumn = Math.min(columns, Math.ceil((to + 2) * step * ratio));
  const scale = 1.5 / ratio;
  for (let px = firstColumn; px < endColumn; px += 1) {
    for (let py = 0; py < rows; py += 1)
      pixels[(py * columns + px) * 4 + 3] = 0;
    const position = clamp((px + 0.5) / ratio / step, 0, last - 1e-3);
    const i = Math.floor(position);
    const t = position - i;
    const thick = mix(snow[i], snow[i + 1], t);
    if (thick < 0.2) continue;
    const ground = mix(base[i], base[i + 1], t);
    const before = Math.max(0, i - 1);
    const after = Math.min(last, i + 2);
    const slope =
      mix(
        snow[i + 1] - base[i + 1] - snow[before] + base[before],
        snow[after] - base[after] - snow[i] + base[i],
        t
      ) /
      (2 * step);
    const tx = (Math.floor(px * scale) + texture) & 255;
    const fullness = Math.min(1, thick / 5);
    const lip = smooth(clamp((thick - 2.5) / (depth * 0.65), 0, 1));
    const jag =
      grain[((px * 5 + texture) & 255) * RELIEF_SIZE + ((px * 3) & 255)] - 0.5;
    const rough = value[((texture * 7) & 255) * RELIEF_SIZE + tx];
    const under = value[((texture * 11 + 90) & 255) * RELIEF_SIZE + tx];
    const top = head + ground - thick + (rough * 1.1 + jag * 0.3) * fullness;
    const bottom =
      head +
      ground +
      mix(drape[i], drape[i + 1], t) * lip +
      (under * 1.8 + jag * 0.4) * fullness * 0.8;
    const crest = Math.min(Math.max(0.6, bottom - top) * 0.8, 18);
    const cover = thick / 2.2;
    const firstRow = Math.max(0, Math.floor((top - 2) * ratio));
    const lastRow = Math.min(rows - 1, Math.ceil((bottom + 3) * ratio));
    for (let py = firstRow; py <= lastRow; py += 1) {
      const y = (py + 0.5) / ratio;
      const texel =
        ((Math.floor(py * scale) + texture) & 255) * RELIEF_SIZE + tx;
      const inside =
        clamp((y - top) * ratio + 0.5, 0, 1) *
        clamp((bottom - y) * ratio + 0.5, 0, 1);
      // Thin snow is a dusting with gaps; loose grains stand just outside the edges.
      const dusting = clamp(
        cover + value[texel] * Math.max(0, 1.7 - cover),
        0,
        1
      );
      const distance = Math.max((top - y) / 2, (y - bottom) / 3, 0);
      const loose = grain[texel] > 0.93 + distance * 0.06 ? 0.6 * fullness : 0;
      const alpha = Math.max(inside * dusting, loose);
      if (alpha <= 0) continue;
      const roll = clamp((y - top) / crest, 0, 1) * (Math.PI / 2);
      const nx =
        -slope * 1.2 * Math.max(0.4, Math.cos(roll)) - slopeX[texel] * 0.3;
      const ny = -Math.cos(roll) - slopeY[texel] * 0.3;
      const nz = 0.55 + Math.sin(roll) * 0.6;
      const facing =
        (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) /
        Math.hypot(nx, ny, nz);
      const cavity = Math.min(1, 1 + value[texel] * 0.16);
      const rim = 0.9 + 0.1 * clamp((y - top) / 2.5, 0, 1);
      const glint = grain[texel] > 0.985 ? 0.2 : 0;
      const tone = clamp(
        clamp((facing + 0.5) / 1.36, 0, 1) * cavity * rim + glint,
        0,
        1
      );
      const offset = (py * columns + px) * 4;
      pixels[offset] = mix(shade[0], light[0], tone);
      pixels[offset + 1] = mix(shade[1], light[1], tone);
      pixels[offset + 2] = mix(shade[2], light[2], tone);
      pixels[offset + 3] = alpha * 255;
    }
  }
  surface.context.putImageData(
    image,
    0,
    0,
    firstColumn,
    0,
    endColumn - firstColumn,
    rows
  );
  for (let i = from; i <= to; i += 1) painted[i] = snow[i];
};

/** Paints the parts that changed until `isLate` says the frame has no time left. */
const paintSurface = (
  surface: Surface,
  relief: Relief,
  palette: SnowPalette,
  isLate: () => boolean
): boolean => {
  const last = surface.snow.length - 1;
  for (let from = 0; from <= last; from += TILE) {
    const to = Math.min(last, from + TILE - 1);
    if (!isTileDirty(surface, from, to)) continue;
    if (isLate()) return false;
    paintTile(surface, from, to, relief, palette);
  }
  return true;
};

export type { Surface };
export {
  carveSnow,
  createSurface,
  depositSnow,
  isLanding,
  loadOf,
  paintSurface,
  settleSnow,
  topAt,
};
