type Rgb = readonly [number, number, number];

const createCanvas = (width: number, height: number): OffscreenCanvas =>
  new OffscreenCanvas(
    Math.max(1, Math.ceil(width)),
    Math.max(1, Math.ceil(height))
  );

const contextOf = (
  canvas: OffscreenCanvas
): OffscreenCanvasRenderingContext2D => {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("snow: the browser gave no 2D canvas context");
  return context;
};

const parseColor = (hex: string): Rgb => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
};

export type { Rgb };
export { contextOf, createCanvas, parseColor };
