const TAU = Math.PI * 2;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

const mix = (from: number, to: number, share: number): number =>
  from + (to - from) * share;

const smooth = (share: number): number => share * share * (3 - 2 * share);

const randomBetween = (min: number, max: number): number =>
  min + Math.random() * (max - min);

const sum = (values: Float32Array): number => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};

export { clamp, mix, randomBetween, smooth, sum, TAU };
