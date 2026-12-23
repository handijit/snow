/** What a stand-in canvas was asked to draw, in order. */
type Drawing = {
  image: FakeCanvas;
  alpha: number;
  transform: number[];
  /** `x, y, width, height` on the target. */
  target: number[];
  /** Only for the ball: the square cut out of its picture. */
  source: number[] | null;
};

type Fill = { color: unknown; alpha: number };
type Pixels = { width: number; height: number; data: Uint8ClampedArray };

class FakeContext {
  drawings: Drawing[] = [];
  fills: Fill[] = [];
  strokes: unknown[] = [];
  stops: string[] = [];
  image: Pixels | null = null;
  puts = 0;
  globalAlpha = 1;
  fillStyle: unknown = "";
  strokeStyle: unknown = "";
  lineCap = "";
  lineWidth = 1;
  private transform = [1, 0, 0, 1, 0, 0];

  setTransform(...values: number[]): void {
    this.transform = values;
  }

  /** The scene clears its canvas once a frame, so only the last frame is kept. */
  clearRect(): void {
    this.drawings = [];
  }

  drawImage(image: FakeCanvas, ...rest: number[]): void {
    const { globalAlpha: alpha, transform } = this;
    this.drawings.push({
      image,
      alpha,
      transform,
      target: rest.slice(-4),
      source: rest.length === 8 ? rest.slice(0, 4) : null,
    });
  }

  createImageData(width: number, height: number): Pixels {
    return { width, height, data: new Uint8ClampedArray(width * height * 4) };
  }

  putImageData(image: Pixels): void {
    this.image = image;
    this.puts += 1;
  }

  createRadialGradient() {
    return {
      addColorStop: (_at: number, color: string) => this.stops.push(color),
    };
  }

  fill(): void {
    this.fills.push({ color: this.fillStyle, alpha: this.globalAlpha });
  }

  stroke(): void {
    this.strokes.push(this.strokeStyle);
  }

  fillRect(): void {}
  translate(): void {}
  rotate(): void {}
  beginPath(): void {}
  closePath(): void {}
  moveTo(): void {}
  lineTo(): void {}
}

/** The parts of WebGL the ball painter uses; each switch breaks one step. */
class FakeGl {
  VERTEX_SHADER = 1;
  FRAGMENT_SHADER = 2;
  LINK_STATUS = 3;
  draws = 0;
  uniforms = new Map<string, number[]>();
  viewports: number[][] = [];
  isLost = false;

  constructor(
    private readonly breaks: { shader?: boolean; link?: boolean } = {}
  ) {}

  createProgram = () => ({});
  createShader = () => (this.breaks.shader ? null : {});
  createBuffer = () => ({});
  getProgramParameter = () => !this.breaks.link;
  getAttribLocation = () => 0;
  getUniformLocation = (_program: unknown, name: string) => name;
  isContextLost = () => this.isLost;
  uniform1f = (name: string, value: number) => this.uniforms.set(name, [value]);
  uniform3f = (name: string, ...values: number[]) =>
    this.uniforms.set(name, values);
  uniformMatrix3fv = (name: string, _flip: boolean, values: number[]) =>
    this.uniforms.set(name, values);
  viewport = (...values: number[]) => this.viewports.push(values);
  drawArrays = () => (this.draws += 1);
  shaderSource(): void {}
  compileShader(): void {}
  attachShader(): void {}
  linkProgram(): void {}
  useProgram(): void {}
  bindBuffer(): void {}
  bufferData(): void {}
  enableVertexAttribArray(): void {}
  vertexAttribPointer(): void {}
  clearColor(): void {}
  clear(): void {}
}

class FakeCanvas {
  /** What the next canvas asked for WebGL gets; `null` as on a device without it. */
  static gl: FakeGl | null = null;
  static has2d = true;
  readonly context = new FakeContext();

  constructor(
    public width: number,
    public height: number
  ) {}

  getContext(kind: string): FakeContext | FakeGl | null {
    if (kind === "webgl") return FakeCanvas.gl;
    return FakeCanvas.has2d ? this.context : null;
  }
}

/** A stand-in passed where the library expects the browser's own canvas. */
const asOffscreen = (canvas: FakeCanvas): OffscreenCanvas =>
  canvas as unknown as OffscreenCanvas;

export type { Drawing };
export { asOffscreen, FakeCanvas, FakeGl };
