import type { SnowPalette } from "../types/message.type";
import { BALL_FRAGMENT, BALL_VERTEX } from "./ball-shader.constants";
import { contextOf, createCanvas, parseColor } from "./canvas.helper";
import { clamp, mix } from "./math.helper";
import type { Noise } from "./noise";
import type { Matrix } from "./rotation.helper";

const LIGHT = [-0.45, -0.74, 0.5] as const;
const BUMP = 0.42;
const BALL_OCTAVES = [
  [2.6, 0.42],
  [6.5, 0.34],
  [15, 0.26],
] as const;
/** Painting on the processor costs too much above this size; the picture is scaled up instead. */
const MAX_CPU_RADIUS = 60;
/** The shader's square reaches past the ball by this much: its rim is uneven. */
const EXTENT = 1.12;
const BUFFER_STEP = 64;

type Ball = { radius: number; turn: Matrix };
/** A picture of a ball: the square of `source` pixels in `image` is drawn `size` CSS pixels wide. */
type BallPicture = { image: OffscreenCanvas; source: number; size: number };
type BallPainter = (ball: Ball, ratio: number) => BallPicture;

type LumpOptions = {
  radius: number;
  turn: Matrix;
  lumpiness: number;
  seed: number;
};

/** Paints a lit lump of snow pixel by pixel and returns the size of its square. */
const paintLump = (
  canvas: OffscreenCanvas,
  noise: Noise,
  palette: SnowPalette,
  { radius, turn, lumpiness, seed }: LumpOptions
): number => {
  const size = Math.ceil(radius * (2 + lumpiness * 2.4)) + 4;
  canvas.width = size;
  canvas.height = size;
  const context = contextOf(canvas);
  const image = context.createImageData(size, size);
  const pixels = image.data;
  const snow = parseColor(palette.snow);
  const shade = parseColor(palette.shade);
  const middle = size / 2;
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = turn;
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const dx = (px + 0.5 - middle) / radius;
      const dy = (py + 0.5 - middle) / radius;
      const length = Math.max(Math.hypot(dx, dy), 1e-4);
      if (length > 1 + lumpiness * 1.2) continue;
      const ex = dx / length;
      const ey = dy / length;
      const rx = m0 * ex + m3 * ey;
      const ry = m1 * ex + m4 * ey;
      const rz = m2 * ex + m5 * ey;
      const rim =
        1 +
        noise.sample(rx * 1.9 + seed, ry * 1.9 + 9, rz * 1.9 + 5) * lumpiness +
        noise.sample(rx * 6 + seed, ry * 6 + 3, rz * 6 + 7) * lumpiness * 0.4;
      const alpha = clamp((rim - length) * radius + 0.5, 0, 1);
      if (alpha === 0) continue;
      const x = dx / rim;
      const y = dy / rim;
      const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
      const ox = m0 * x + m3 * y + m6 * z;
      const oy = m1 * x + m4 * y + m7 * z;
      const oz = m2 * x + m5 * y + m8 * z;
      let height = 0;
      let gx = 0;
      let gy = 0;
      let gz = 0;
      for (const [frequency, weight] of BALL_OCTAVES) {
        noise.sample(
          ox * frequency + seed,
          oy * frequency + 11,
          oz * frequency + 17
        );
        height += noise.value * weight;
        gx += noise.x * weight;
        gy += noise.y * weight;
        gz += noise.z * weight;
      }
      const nx = x - (m0 * gx + m1 * gy + m2 * gz) * BUMP;
      const ny = y - (m3 * gx + m4 * gy + m5 * gz) * BUMP;
      const nz = z - (m6 * gx + m7 * gy + m8 * gz) * BUMP;
      const norm = Math.max(Math.hypot(nx, ny, nz), 1e-4);
      const facing = (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / norm;
      const light = (facing + 0.42) / 1.3 + Math.max(0, ny / norm) * 0.12;
      const tone = clamp(light, 0, 1) * clamp(0.95 + height * 0.42, 0.6, 1);
      const offset = (py * size + px) * 4;
      pixels[offset] = mix(shade[0], snow[0], tone);
      pixels[offset + 1] = mix(shade[1], snow[1], tone);
      pixels[offset + 2] = mix(shade[2], snow[2], tone);
      pixels[offset + 3] = alpha * 255;
    }
  }
  context.putImageData(image, 0, 0);
  return size;
};

const createCpuPainter = (noise: Noise, palette: SnowPalette): BallPainter => {
  const canvas = createCanvas(1, 1);
  return ({ radius, turn }, ratio) => {
    const limited = Math.min(radius * ratio, MAX_CPU_RADIUS);
    const source = paintLump(canvas, noise, palette, {
      radius: limited,
      turn,
      lumpiness: 0.07,
      seed: 2.5,
    });
    return { image: canvas, source, size: (source * radius) / limited };
  };
};

const linkProgram = (gl: WebGLRenderingContext): WebGLProgram | null => {
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, BALL_VERTEX],
    [gl.FRAGMENT_SHADER, BALL_FRAGMENT],
  ] as const) {
    const shader = gl.createShader(kind);
    // Null only when the context has just been lost; the processor paints the ball then.
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
};

/** Paints the snowball on the graphics card, or on the processor where there is none. */
const createBallPainter = (noise: Noise, palette: SnowPalette): BallPainter => {
  const paintOnCpu = createCpuPainter(noise, palette);
  const canvas = createCanvas(BUFFER_STEP, BUFFER_STEP);
  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
  });
  const program = gl && linkProgram(gl);
  if (!gl || !program) return paintOnCpu;

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW
  );
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const turnAt = uniform("turn");
  const radiusAt = uniform("radius");
  const cssRadiusAt = uniform("cssRadius");
  gl.uniform1f(uniform("extent"), EXTENT);
  for (const name of ["snow", "shade"] as const) {
    const [r, g, b] = parseColor(palette[name]);
    gl.uniform3f(uniform(name), r / 255, g / 255, b / 255);
  }

  return (ball, ratio) => {
    if (gl.isContextLost()) return paintOnCpu(ball, ratio);
    const size = ball.radius * 2 * EXTENT;
    const source = Math.ceil(size * ratio);
    // A growing ball would resize the buffer on every frame; it grows in steps instead.
    const buffer = Math.ceil(source / BUFFER_STEP) * BUFFER_STEP;
    if (canvas.width !== buffer) {
      canvas.width = buffer;
      canvas.height = buffer;
    }
    const [a, b, c, d, e, f, g, h, i] = ball.turn;
    gl.viewport(0, buffer - source, source, source);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniformMatrix3fv(turnAt, false, [a, d, g, b, e, h, c, f, i]);
    gl.uniform1f(radiusAt, source / 2 / EXTENT);
    gl.uniform1f(cssRadiusAt, ball.radius);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return { image: canvas, source, size };
  };
};

export type { Ball, BallPainter };
export { createBallPainter, LIGHT, paintLump };
