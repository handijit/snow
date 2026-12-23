import { clamp, randomBetween, TAU } from "./math.helper";
import type { Matrix } from "./rotation.helper";
import { CHUNK_COUNT, CRYSTAL_COUNT, GRAIN_COUNT } from "./sprites";

const GRAVITY = 2200;
/** The share of the swept snow's area the ball keeps: it is packed. */
const PACKING = 0.5;
/** The ball stops growing here, so it never covers what the visitor came to read. */
const MAX_BALL_RADIUS = 56;
const MAX_BALL_AREA = (Math.PI * MAX_BALL_RADIUS ** 2) / PACKING;

type Body = { x: number; y: number; vx: number; vy: number };

type Flake = Body & {
  /** 0 is far away, 1 is right in front of the visitor. */
  nearness: number;
  radius: number;
  alpha: number;
  fall: number;
  response: number;
  sway: number;
  swaySpeed: number;
  phase: number;
  angle: number;
  spin: number;
  sprite: number;
};

type Particle = Body & {
  kind: "powder" | "chunk" | "puff";
  radius: number;
  /** Snow it adds where it lands. */
  area: number;
  /** The speed it falls at in still air. */
  terminal: number;
  age: number;
  life: number;
  angle: number;
  spin: number;
  sprite: number;
};

type Shot = Body & { radius: number; turn: Matrix; spin: number[] };

const areaToRadius = (area: number): number =>
  Math.sqrt((area * PACKING) / Math.PI);

const createFlake = (width: number, height: number): Flake => {
  const nearness = Math.random() ** 1.25;
  return {
    nearness,
    x: Math.random() * width,
    y: Math.random() * height,
    vx: 0,
    vy: 20,
    radius: (1.1 + nearness ** 2.1 * 8.5) * randomBetween(0.7, 1.35),
    alpha: 0.6 + nearness * 0.4,
    fall: (24 + nearness * 66) * randomBetween(0.85, 1.15),
    response: randomBetween(1.6, 3.2),
    sway: randomBetween(6, 22) * (0.4 + nearness),
    swaySpeed: randomBetween(0.9, 2.2),
    phase: randomBetween(0, TAU),
    angle: randomBetween(0, TAU),
    spin: randomBetween(-0.9, 0.9),
    sprite: Math.floor(Math.random() * CRYSTAL_COUNT),
  };
};

const createPowder = ({ x, y, vx, vy }: Body, spread: number): Particle => {
  const radius = randomBetween(0.5, 1.6);
  const angle = randomBetween(0, TAU);
  const speed = spread * Math.random();
  return {
    kind: "powder",
    x,
    y,
    vx: vx + Math.cos(angle) * speed,
    vy: vy + Math.sin(angle) * speed,
    radius,
    area: 0,
    terminal: 45 + radius * 75,
    age: 0,
    life: randomBetween(0.8, 2.2),
    angle: 0,
    spin: 0,
    sprite: Math.floor(Math.random() * GRAIN_COUNT),
  };
};

/** The pieces, the powder and the mist of a ball that has hit something at `y`. */
const createDebris = (
  { x, vx, radius }: Shot,
  y: number,
  impact: number
): Particle[] => {
  const debris: Particle[] = [];
  const chunkCount = Math.round(8 + radius * 0.5);
  for (let i = 0; i < chunkCount; i += 1) {
    const angle = -Math.PI / 2 + randomBetween(-1.25, 1.25);
    const speed = impact * randomBetween(0.08, 0.36);
    const size = Math.max(1.4, radius * 0.22 * randomBetween(0.3, 1.5));
    debris.push({
      kind: "chunk",
      x: x + randomBetween(-0.7, 0.7) * radius,
      y: y - Math.random() * radius * 0.8,
      vx: vx * randomBetween(0.1, 0.45) + Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: size,
      area: Math.PI * size ** 2,
      terminal: 420 + size * 90,
      age: 0,
      life: 6,
      angle: randomBetween(0, TAU),
      spin: randomBetween(-9, 9),
      sprite: Math.floor(Math.random() * CHUNK_COUNT),
    });
  }
  const powderCount = Math.round(30 + radius * 1.8);
  for (let i = 0; i < powderCount; i += 1) {
    const start = {
      x: x + randomBetween(-0.8, 0.8) * radius,
      y: y - Math.random() * radius,
      vx: vx * 0.25,
      vy: -impact * randomBetween(0.05, 0.3),
    };
    debris.push(createPowder(start, impact * 0.32));
  }
  for (let i = 0; i < 5; i += 1) {
    debris.push({
      kind: "puff",
      x: x + randomBetween(-0.7, 0.7) * radius,
      y: y - randomBetween(0.1, 0.9) * radius,
      vx: vx * 0.12 + randomBetween(-130, 130),
      vy: -randomBetween(15, 110),
      radius: radius * randomBetween(0.4, 0.9),
      area: 0,
      terminal: 22,
      age: 0,
      life: randomBetween(0.5, 1),
      angle: 0,
      spin: 0,
      sprite: 0,
    });
  }
  return debris;
};

/** Moves a body under gravity and air drag that grows with the square of its speed. */
const fall = (
  body: Body,
  wind: number,
  terminal: number,
  seconds: number
): void => {
  body.vy += GRAVITY * seconds;
  const rx = body.vx - wind;
  const damping =
    1 + (GRAVITY / terminal ** 2) * Math.hypot(rx, body.vy) * seconds;
  body.vx = wind + rx / damping;
  body.vy /= damping;
  body.x += body.vx * seconds;
  body.y += body.vy * seconds;
};

/** The breeze at a point: a slow swell, an occasional gust and small eddies. */
const windAt = (x: number, y: number, clock: number): number =>
  12 * Math.sin(clock * 0.11) +
  8 * Math.sin(clock * 0.37 + 1) +
  42 * Math.max(0, Math.sin(clock * 0.13 + 2)) ** 5 +
  9 * Math.sin(x * 0.006 + y * 0.009 + clock * 0.55) +
  5 * Math.sin(x * 0.017 - y * 0.013 - clock * 0.8);

/** Speeds a gust up towards the pointer's pull; a weaker pull the same way leaves it to die down. */
const stir = (breeze: number, pull: number, share: number): number => {
  const isStronger = Math.abs(pull) > Math.abs(breeze) || pull * breeze < 0;
  return isStronger ? breeze + (pull - breeze) * share : breeze;
};

const limitSpeed = (vx: number, vy: number, max: number): [number, number] => {
  const share = clamp(max / Math.max(1, Math.hypot(vx, vy)), 0, 1);
  return [vx * share, vy * share];
};

export type { Body, Flake, Particle, Shot };
export {
  areaToRadius,
  createDebris,
  createFlake,
  createPowder,
  fall,
  limitSpeed,
  MAX_BALL_AREA,
  stir,
  windAt,
};
