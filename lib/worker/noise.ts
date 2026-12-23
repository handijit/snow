import { mix } from "./math.helper";

const LATTICE = 32;

/** Smooth 3D value noise in -1..1 and its slope. The last sample is read from the fields. */
class Noise {
  value = 0;
  x = 0;
  y = 0;
  z = 0;

  private readonly lattice = Float32Array.from(
    { length: LATTICE ** 3 },
    () => Math.random() * 2 - 1
  );

  sample(px: number, py: number, pz: number): number {
    const { lattice } = this;
    const fx = Math.floor(px);
    const fy = Math.floor(py);
    const fz = Math.floor(pz);
    const u = px - fx;
    const v = py - fy;
    const w = pz - fz;
    const x0 = fx & 31;
    const x1 = (fx + 1) & 31;
    const y0 = (fy & 31) << 5;
    const y1 = ((fy + 1) & 31) << 5;
    const z0 = (fz & 31) << 10;
    const z1 = ((fz + 1) & 31) << 10;
    const su = u * u * (3 - 2 * u);
    const sv = v * v * (3 - 2 * v);
    const sw = w * w * (3 - 2 * w);
    const a = lattice[x0 | y0 | z0];
    const b = lattice[x1 | y0 | z0];
    const c = lattice[x0 | y1 | z0];
    const d = lattice[x1 | y1 | z0];
    const e = lattice[x0 | y0 | z1];
    const f = lattice[x1 | y0 | z1];
    const g = lattice[x0 | y1 | z1];
    const h = lattice[x1 | y1 | z1];
    const ab = a + (b - a) * su;
    const cd = c + (d - c) * su;
    const ef = e + (f - e) * su;
    const gh = g + (h - g) * su;
    const near = ab + (cd - ab) * sv;
    const far = ef + (gh - ef) * sv;
    this.value = near + (far - near) * sw;
    this.x =
      6 * u * (1 - u) * mix(mix(b - a, d - c, sv), mix(f - e, h - g, sv), sw);
    this.y = 6 * v * (1 - v) * mix(cd - ab, gh - ef, sw);
    this.z = 6 * w * (1 - w) * (far - near);
    return this.value;
  }
}

const RELIEF_SIZE = 256;

/** The grain of settled snow, tiled over every surface. */
type Relief = {
  value: Float32Array;
  slopeX: Float32Array;
  slopeY: Float32Array;
  grain: Float32Array;
};

const OCTAVES = [
  [32, 0.46],
  [64, 0.3],
  [128, 0.24],
] as const;

const createRelief = (noise: Noise): Relief => {
  const size = RELIEF_SIZE * RELIEF_SIZE;
  const value = new Float32Array(size);
  const slopeX = new Float32Array(size);
  const slopeY = new Float32Array(size);
  const grain = Float32Array.from({ length: size }, () => Math.random());
  for (let y = 0; y < RELIEF_SIZE; y += 1) {
    for (let x = 0; x < RELIEF_SIZE; x += 1) {
      const index = y * RELIEF_SIZE + x;
      for (const [cells, weight] of OCTAVES) {
        noise.sample(
          (x * cells) / RELIEF_SIZE,
          (y * cells) / RELIEF_SIZE,
          cells * 0.37
        );
        value[index] += noise.value * weight;
        slopeX[index] += noise.x * weight;
        slopeY[index] += noise.y * weight;
      }
      slopeX[index] += (grain[index] - 0.5) * 0.7;
      slopeY[index] += (grain[(index * 7 + 13) % size] - 0.5) * 0.7;
    }
  }
  return { value, slopeX, slopeY, grain };
};

export type { Relief };
export { createRelief, Noise, RELIEF_SIZE };
