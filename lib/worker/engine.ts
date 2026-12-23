import { headOf } from "../shared/snow.constants";
import type { MessageOf, SnowPalette } from "../types/message.type";
import { type Ball, type BallPainter, createBallPainter } from "./ball-painter";
import {
  areaToRadius,
  type Body,
  createDebris,
  createFlake,
  createPowder,
  fall,
  type Flake,
  limitSpeed,
  MAX_BALL_AREA,
  type Particle,
  type Shot,
  stir,
  windAt,
} from "./bodies";
import { contextOf } from "./canvas.helper";
import { clamp, randomBetween } from "./math.helper";
import { createRelief, Noise } from "./noise";
import { IDENTITY, type Matrix, rotate } from "./rotation.helper";
import {
  CHUNK_RADIUS,
  createSprites,
  CRYSTAL_SIZES,
  GRAIN_COUNT,
  type Sprites,
} from "./sprites";
import {
  carveSnow,
  createSurface,
  depositSnow,
  isLanding,
  loadOf,
  paintSurface,
  settleSnow,
  type Surface,
  topAt,
} from "./surface";

const AREA_PER_FLAKE = 4600;
const MIN_FLAKES = 6;
const MAX_FLAKES = 260;
const MAX_PARTICLES = 260;
/** Below this a 120 Hz screen would draw every frame; 60 a second is enough for snow. */
const MIN_FRAME_MS = 13;
const FRAME_BUDGET_MS = 9;
const PAINT_BUDGET_MS = 5;
const MAX_FRAME_SECONDS = 0.05;
const REVIEW_FRAMES = 60;
const MIN_QUALITY = 0.25;
/** Radius of the bare pointer's sweep, before there is a ball. */
const BRUSH = 9;
const MIN_BALL_RADIUS = 5;
const MAX_THROW_SPEED = 2400;
/** Seconds the pointer may rest before the ball drops: the visitor is reading. */
const HOLD_SECONDS = 5;
/** Flakes farther than this pass behind the cards; nearer than NEAR they pass in front of the ball. */
const FAR = 0.3;
const NEAR = 0.82;

type Hand = Body & {
  turn: Matrix;
  spin: number[];
  radius: number;
  area: number;
  alpha: number;
};

/** The snow scene: takes the page's messages, moves the snow and draws it. */
class Engine {
  private readonly stage: OffscreenCanvas;
  private readonly context: OffscreenCanvasRenderingContext2D;
  private readonly config: MessageOf<"start">["config"];
  private readonly noise = new Noise();
  private readonly relief = createRelief(this.noise);
  private readonly surfaces = new Map<number, Surface>();
  private readonly hand: Hand = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    turn: IDENTITY,
    spin: [0, 0, 0],
    radius: 0,
    area: 0,
    alpha: 1,
  };

  private palette: SnowPalette;
  private sprites: Sprites;
  /** Made with the first ball: most visits never need the graphics card. */
  private paintBall: BallPainter | null = null;
  private visible: Surface[] = [];
  private flakes: Flake[] = [];
  private shots: Shot[] = [];
  private particles: Particle[] = [];
  private pointer: { x: number; y: number } | null = null;
  private isOverControl = false;
  private restSeconds = 0;
  private breezeX = 0;
  private breezeY = 0;
  private ratio = 1;
  private width = 0;
  private height = 0;
  private clock = randomBetween(0, 60);
  /** Seconds it has been snowing. */
  private elapsed = 0;
  private quality: number;
  private averageWork = 0;
  private averageInterval = 16;
  private framesUntilReview = REVIEW_FRAMES;
  private paintCursor = 0;
  private frameId = 0;
  private previousTime = 0;

  constructor({ canvas, config, palette }: MessageOf<"start">) {
    this.stage = canvas;
    this.context = contextOf(canvas);
    this.config = config;
    this.quality = config.quality;
    this.palette = palette;
    this.sprites = createSprites(this.noise, palette);
  }

  setPalette({ palette }: MessageOf<"palette">): void {
    this.palette = palette;
    this.sprites = createSprites(this.noise, palette);
    this.paintBall = null;
    for (const { painted } of this.surfaces.values()) painted.fill(-1);
  }

  resize(message: MessageOf<"resize">): void {
    const { width, height, ratio, columns, rows } = message;
    const scale = this.width ? width / this.width : 1;
    this.width = width;
    this.height = height;
    this.ratio = ratio;
    this.stage.width = columns;
    this.stage.height = rows;
    for (const flake of this.flakes) flake.x *= scale;
    this.populate();
  }

  setSurface({ id, canvas, shape }: MessageOf<"surface">): void {
    const known = this.surfaces.get(id);
    const target = known?.canvas ?? canvas;
    if (!target) return;
    const { depth, buildupSeconds } = this.config;
    const surface = createSurface({
      canvas: target,
      shape,
      depth,
      noise: this.noise,
      load: known ? loadOf(known) : this.elapsed / buildupSeconds,
    });
    this.surfaces.set(id, surface);
  }

  forget({ id }: MessageOf<"forget">): void {
    this.surfaces.delete(id);
  }

  setLayout({ places }: MessageOf<"layout">): void {
    this.visible = places.flatMap(({ id, x, y, height }) => {
      const surface = this.surfaces.get(id);
      if (!surface) return [];
      const left = x - surface.overLeft;
      return [Object.assign(surface, { x, y, height, left })];
    });
  }

  movePointer({ x, y, isOverControl }: MessageOf<"pointer">): void {
    if (!this.pointer) Object.assign(this.hand, { x, y, vx: 0, vy: 0 });
    this.pointer = { x, y };
    this.isOverControl = isOverControl;
    this.restSeconds = 0;
  }

  /** Lets go of the ball with the speed of the hand. */
  throwBall(): void {
    const { hand } = this;
    if (hand.radius >= MIN_BALL_RADIUS) {
      const [vx, vy] = limitSpeed(hand.vx, hand.vy, MAX_THROW_SPEED);
      this.shots.push({
        x: hand.x,
        y: hand.y,
        vx,
        vy,
        radius: hand.radius,
        turn: hand.turn,
        spin: hand.spin.map((value) => value * 0.8 + randomBetween(-1.5, 1.5)),
      });
    }
    Object.assign(hand, { area: 0, radius: 0, spin: [0, 0, 0] });
  }

  leave(): void {
    Object.assign(this.hand, { vx: 0, vy: 0 });
    this.throwBall();
    this.pointer = null;
  }

  run({ isRunning }: MessageOf<"run">): void {
    cancelAnimationFrame(this.frameId);
    if (!isRunning) return;
    this.previousTime = performance.now();
    this.frameId = requestAnimationFrame(this.tick);
  }

  private readonly tick = (time: number): void => {
    this.frameId = requestAnimationFrame(this.tick);
    const interval = time - this.previousTime;
    if (interval < MIN_FRAME_MS) return;
    this.previousTime = time;
    const startedAt = performance.now();
    const seconds = Math.min(interval / 1000, MAX_FRAME_SECONDS);
    this.clock += seconds;
    this.elapsed += seconds;
    for (const surface of this.visible) {
      settleSnow(surface, seconds, this.config.buildupSeconds);
    }
    this.moveHand(seconds);
    this.moveShots(seconds);
    this.moveParticles(seconds);
    this.moveFlakes(seconds);
    this.paintSurfaces();
    this.draw();
    this.reviewQuality(performance.now() - startedAt, interval);
  };

  private populate(): void {
    const area = this.width * this.height;
    const full = Math.min(
      MAX_FLAKES,
      (area / AREA_PER_FLAKE) * this.config.density
    );
    const wanted = Math.max(MIN_FLAKES, Math.round(full * this.quality));
    const { flakes } = this;
    while (flakes.length > wanted) {
      flakes.splice(Math.floor(Math.random() * flakes.length), 1);
    }
    while (flakes.length < wanted) {
      flakes.push(createFlake(this.width, this.height));
    }
    // Drawn in this order: far ones first.
    flakes.sort((a, b) => a.nearness - b.nearness);
  }

  private emit(...particles: Particle[]): void {
    const room = Math.round(MAX_PARTICLES * this.quality);
    this.particles.push(
      ...particles.slice(0, Math.max(0, room - this.particles.length))
    );
  }

  private findLanding(x: number, fromY: number, toY: number) {
    return this.visible.find((surface) => isLanding(surface, x, fromY, toY));
  }

  private isBehindCard(x: number, y: number): boolean {
    return this.visible.some(
      (surface) =>
        x >= surface.x &&
        x <= surface.x + surface.width &&
        y <= surface.y + surface.height &&
        y > topAt(surface, x)
    );
  }

  /** Sweeps the snow on the hand's way from a point to where it is now. */
  private collectFrom(fromX: number, fromY: number): boolean {
    const { hand } = this;
    const head = headOf(this.config.depth);
    const dx = hand.x - fromX;
    const dy = hand.y - fromY;
    const steps = clamp(Math.ceil(Math.hypot(dx, dy) / 5), 1, 60);
    let hasGathered = false;
    for (let i = 1; i <= steps; i += 1) {
      const x = fromX + (dx * i) / steps;
      const y = fromY + (dy * i) / steps;
      const brush = Math.max(BRUSH, areaToRadius(hand.area));
      for (const surface of this.visible) {
        const isNear =
          y + brush >= surface.y - head && y - brush <= surface.y + 60;
        const removed = isNear ? carveSnow(surface, x, y, brush) : 0;
        if (removed === 0) continue;
        hasGathered = true;
        hand.area = Math.min(MAX_BALL_AREA, hand.area + removed * 0.92);
        const crumbs = Math.min(3, removed * 0.035 + Math.random() * 0.8);
        for (let crumb = 1; crumb <= crumbs; crumb += 1) {
          const start = {
            x: x + randomBetween(-0.5, 0.5) * brush,
            y: surface.y,
            vx: hand.vx * 0.25,
            vy: -30 + hand.vy * 0.1,
          };
          this.emit(createPowder(start, 90));
        }
      }
    }
    return hasGathered;
  }

  private moveHand(seconds: number): void {
    const { hand, pointer } = this;
    const calm = Math.exp(-seconds * 0.9);
    this.breezeX *= calm;
    this.breezeY *= calm;
    if (!pointer) return;
    // The hand follows the pointer like a spring that a bigger ball makes lazier.
    const stiffness = 46 / (1 + areaToRadius(hand.area) / 160);
    const substeps = Math.ceil(seconds / 0.006);
    const dt = seconds / substeps;
    const { x: fromX, y: fromY } = hand;
    for (let i = 0; i < substeps; i += 1) {
      hand.vx +=
        (stiffness ** 2 * (pointer.x - hand.x) - 1.8 * stiffness * hand.vx) *
        dt;
      hand.vy +=
        (stiffness ** 2 * (pointer.y - hand.y) - 1.8 * stiffness * hand.vy) *
        dt;
      hand.x += hand.vx * dt;
      hand.y += hand.vy * dt;
    }
    const share = Math.min(1, seconds * 2.6);
    this.breezeX = stir(this.breezeX, clamp(hand.vx * 0.22, -320, 320), share);
    this.breezeY = stir(this.breezeY, clamp(hand.vy * 0.16, -200, 200), share);

    const isRolling = this.collectFrom(fromX, fromY);
    const grown = areaToRadius(hand.area);
    hand.radius += (grown - hand.radius) * Math.min(1, seconds * 12);
    const lever = Math.max(grown, 16);
    // On snow the ball rolls along the edge; in the air it only leans into the movement.
    const lean = isRolling ? 0.45 : 1;
    const target = [
      clamp((-hand.vy / lever) * lean, -16, 16),
      clamp((hand.vx / lever) * lean, -16, 16),
      isRolling ? clamp(hand.vx / lever, -16, 16) : 0,
    ];
    const isMoving = Math.hypot(hand.vx, hand.vy) > 30;
    const grip = Math.min(1, seconds * (isMoving ? 14 : 3.2));
    hand.spin = hand.spin.map(
      (value, axis) => value + (target[axis] - value) * grip
    );
    hand.turn = rotate(
      hand.turn,
      hand.spin.map((value) => value * seconds)
    );
    const alpha = this.isOverControl ? 0.3 : 1;
    hand.alpha += (alpha - hand.alpha) * Math.min(1, seconds * 12);

    this.restSeconds += seconds;
    if (this.restSeconds > HOLD_SECONDS) this.throwBall();
  }

  private moveShots(seconds: number): void {
    this.shots = this.shots.filter((shot) => {
      const { radius } = shot;
      const fromY = shot.y + radius;
      const wind = windAt(shot.x, shot.y, this.clock);
      fall(shot, wind, 1500 + radius * 40, seconds);
      shot.turn = rotate(
        shot.turn,
        shot.spin.map((value) => value * seconds)
      );
      const bottom = shot.y + radius;
      const impact = Math.hypot(shot.vx * 0.4, shot.vy);
      const surface =
        shot.vy > 0 ? this.findLanding(shot.x, fromY, bottom) : undefined;
      if (surface) {
        const ground = topAt(surface, shot.x);
        const crater = clamp(impact / 1400, 0.15, 0.8) * radius;
        const ejected = carveSnow(
          surface,
          shot.x,
          ground - radius + crater,
          radius
        );
        depositSnow(surface, {
          x: shot.x,
          area: Math.PI * radius ** 2 * 0.3 + ejected * 0.6,
          spread: radius * 1.7,
          roughness: 0.3,
        });
        // Above the fresh heap: pieces that start inside it would land at once.
        this.emit(...createDebris(shot, topAt(surface, shot.x) - 2, impact));
        return false;
      }
      if (bottom >= this.height) {
        this.emit(...createDebris(shot, this.height, impact));
        return false;
      }
      return shot.x > -radius * 2 && shot.x < this.width + radius * 2;
    });
  }

  private moveParticles(seconds: number): void {
    this.particles = this.particles.filter((particle) => {
      const fromY = particle.y;
      const wind =
        windAt(particle.x, particle.y, this.clock) + this.breezeX * 0.5;
      fall(particle, wind, particle.terminal, seconds);
      particle.age += seconds;
      particle.angle += particle.spin * seconds;
      const isAlive =
        particle.age < particle.life && particle.y < this.height + 20;
      if (particle.kind === "puff" || particle.vy <= 0) return isAlive;
      const surface = this.findLanding(particle.x, fromY, particle.y);
      if (!surface) return isAlive;
      depositSnow(surface, {
        x: particle.x,
        area: particle.area * 0.35 + 0.6,
        spread: Math.max(4, particle.radius * 1.3),
        roughness: 0.2,
      });
      return false;
    });
  }

  private moveFlakes(seconds: number): void {
    const { hand, width } = this;
    const speed = this.pointer ? Math.hypot(hand.vx, hand.vy) : 0;
    const reach = 150 + hand.radius;
    for (const flake of this.flakes) {
      const { nearness } = flake;
      const fromY = flake.y;
      flake.phase += flake.swaySpeed * seconds;
      const wind =
        windAt(flake.x, flake.y, this.clock) * (0.35 + nearness * 1.3) +
        this.breezeX * (0.45 + nearness * 0.8);
      const targetX = wind + Math.cos(flake.phase) * flake.sway;
      const targetY =
        flake.fall * (1 + 0.16 * Math.sin(flake.phase * 2)) +
        this.breezeY * (0.3 + nearness * 0.6);
      const blend = Math.min(1, flake.response * seconds);
      flake.vx += (targetX - flake.vx) * blend;
      flake.vy += (targetY - flake.vy) * blend;
      const dx = flake.x - hand.x;
      const dy = flake.y - hand.y;
      const distance = Math.hypot(dx, dy);
      if (speed > 60 && distance < reach) {
        // The hand drags the air along and leaves a swirl on both sides of its path.
        const push = (1 - distance / reach) ** 1.5 * Math.min(1, seconds * 7);
        const curl = (hand.vx * dy - hand.vy * dx) / (reach * speed);
        flake.vx += (hand.vx * 0.5 - dy * curl * 2 - flake.vx) * push;
        flake.vy += (hand.vy * 0.5 + dx * curl * 2 - flake.vy) * push;
      }
      flake.x += flake.vx * seconds;
      flake.y = Math.max(-40, flake.y + flake.vy * seconds);
      flake.angle += (flake.spin + flake.vx * 0.006) * seconds;
      if (flake.x < -20) flake.x += width + 40;
      else if (flake.x > width + 20) flake.x -= width + 40;

      const canLand = nearness >= FAR && nearness <= NEAR && flake.vy > 0;
      const surface = canLand
        ? this.findLanding(flake.x, fromY, flake.y)
        : undefined;
      if (surface) {
        const area = flake.radius * 1.2;
        depositSnow(surface, { x: flake.x, area, spread: 4, roughness: 0 });
      }
      const isCaught =
        hand.radius >= MIN_BALL_RADIUS && distance < hand.radius * 0.8;
      if (surface || isCaught || flake.y > this.height + 14) {
        flake.y = -14;
        flake.x = Math.random() * width;
      }
    }
  }

  private paintSurfaces(): void {
    const deadline = performance.now() + PAINT_BUDGET_MS;
    const isLate = (): boolean => performance.now() > deadline;
    const count = this.visible.length;
    for (let visited = 0; visited < count; visited += 1) {
      const index = (this.paintCursor + visited) % count;
      if (paintSurface(this.visible[index], this.relief, this.palette, isLate))
        continue;
      // The next frame goes on here, so the last cards are not left waiting for ever.
      this.paintCursor = index;
      return;
    }
  }

  private draw(): void {
    const { context, flakes, hand } = this;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.stage.width, this.stage.height);
    for (const flake of flakes)
      if (flake.nearness <= NEAR) this.drawFlake(flake);
    for (const particle of this.particles) this.drawParticle(particle);
    for (const shot of this.shots) this.drawBall(shot, 1);
    if (hand.radius >= MIN_BALL_RADIUS) this.drawBall(hand, hand.alpha);
    for (const flake of flakes)
      if (flake.nearness > NEAR) this.drawFlake(flake);
    context.globalAlpha = 1;
  }

  private drawFlake(flake: Flake): void {
    const { context, ratio, sprites } = this;
    if (flake.nearness < FAR && this.isBehindCard(flake.x, flake.y)) return;
    context.globalAlpha = flake.alpha;
    const size = flake.radius * 2;
    const pixels = size * ratio;
    if (pixels < 7) {
      const grain = sprites.grains[flake.sprite % GRAIN_COUNT];
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.drawImage(
        grain,
        flake.x - size / 2,
        flake.y - size / 2,
        size,
        size
      );
      return;
    }
    const level = CRYSTAL_SIZES.filter((width) => width < pixels).length;
    const c = Math.cos(flake.angle) * ratio;
    const s = Math.sin(flake.angle) * ratio;
    // A falling crystal tumbles: it is seen more or less from the side.
    const tilt = 0.72 + 0.28 * Math.cos(flake.phase * 0.6);
    context.setTransform(
      c,
      s,
      -s * tilt,
      c * tilt,
      flake.x * ratio,
      flake.y * ratio
    );
    const crystal = sprites.crystals[flake.sprite];
    const image = crystal[Math.min(level, crystal.length - 1)];
    context.drawImage(image, -size / 2, -size / 2, size, size);
  }

  private drawBall(ball: Ball & Body, alpha: number): void {
    const { context, ratio, sprites } = this;
    const { x, y, radius } = ball;
    this.paintBall ??= createBallPainter(this.noise, this.palette);
    const { image, source, size } = this.paintBall(ball, ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const lift = Math.min(1, 26 / radius + 0.35);
    // A wide faint shadow and a tight dark one: the ball floats just above the page.
    for (const [width, strength, right, down] of [
      [2.75, 0.34, 0.3, 0.46],
      [2.25, 0.3, 0.13, 0.24],
    ]) {
      const cast = radius * width;
      context.globalAlpha = strength * alpha;
      context.drawImage(
        sprites.shadow,
        x - cast / 2 + radius * right * lift,
        y - cast / 2 + radius * down * lift,
        cast,
        cast
      );
    }
    context.globalAlpha = alpha;
    context.drawImage(
      image,
      0,
      0,
      source,
      source,
      x - size / 2,
      y - size / 2,
      size,
      size
    );
  }

  private drawParticle(particle: Particle): void {
    const { context, ratio, sprites } = this;
    const { kind, x, y, radius, angle, sprite, age, life } = particle;
    const remaining = 1 - age / life;
    const c = Math.cos(angle) * ratio;
    const s = Math.sin(angle) * ratio;
    context.setTransform(c, s, -s, c, x * ratio, y * ratio);
    let image = sprites.grains[sprite % GRAIN_COUNT];
    let size = radius * 2;
    let alpha = Math.min(0.95, remaining * 1.8);
    if (kind === "puff") {
      image = sprites.mist;
      size = radius * (2 + 3 * Math.sqrt(age / life));
      alpha = 0.22 * remaining ** 1.5;
    } else if (kind === "chunk") {
      image = sprites.chunks[sprite];
      size = (radius * image.width) / CHUNK_RADIUS;
      alpha = Math.min(1, remaining * 4);
    }
    context.globalAlpha = alpha;
    context.drawImage(image, -size / 2, -size / 2, size, size);
  }

  /** Fewer flakes when the device cannot keep up, more again when it has time to spare. */
  private reviewQuality(work: number, interval: number): void {
    this.averageWork += (work - this.averageWork) * 0.05;
    this.averageInterval +=
      (Math.min(interval, 100) - this.averageInterval) * 0.05;
    this.framesUntilReview -= 1;
    if (this.framesUntilReview > 0) return;
    this.framesUntilReview = REVIEW_FRAMES;
    const isStruggling =
      this.averageWork > FRAME_BUDGET_MS || this.averageInterval > 27;
    const isComfortable =
      this.averageWork < FRAME_BUDGET_MS / 2 && this.averageInterval < 21;
    const change = isStruggling ? -0.15 : isComfortable ? 0.05 : 0;
    this.quality = clamp(
      this.quality + change,
      MIN_QUALITY,
      this.config.quality
    );
    this.populate();
  }
}

export default Engine;
