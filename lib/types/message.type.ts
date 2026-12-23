/** The colours of the snow, each as `#rrggbb`. */
type SnowPalette = {
  /** The falling crystals. It must stand out from the page's background. */
  flake: string;
  /** Settled snow and the snowball where the light falls. */
  snow: string;
  /** Settled snow and the snowball in the shade. */
  shade: string;
  /** The shadow the snowball casts on the page. */
  shadow: string;
};

type EngineConfig = {
  /** Flakes per area, relative to the default. */
  density: number;
  /** Average depth of the settled snow, in CSS pixels. */
  depth: number;
  /** Seconds until the snow on a surface is mostly built up. */
  buildupSeconds: number;
  /** The share of flakes the device starts with, 0 to 1. */
  quality: number;
};

/** The outline of a surface the snow settles on, in CSS pixels. */
type SurfaceShape = {
  width: number;
  /** Device pixels per CSS pixel of the surface's canvas. */
  ratio: number;
  radiusLeft: number;
  radiusRight: number;
  /** How far the canvas reaches past the element on each side. */
  overLeft: number;
  overRight: number;
  /** The canvas size, in device pixels. */
  columns: number;
  rows: number;
};

/** Where a surface is on the stage now. */
type SurfacePlace = { id: number; x: number; y: number; height: number };

type SnowMessage =
  | {
      type: "start";
      canvas: OffscreenCanvas;
      config: EngineConfig;
      palette: SnowPalette;
    }
  | { type: "palette"; palette: SnowPalette }
  | {
      type: "resize";
      width: number;
      height: number;
      ratio: number;
      columns: number;
      rows: number;
    }
  | {
      type: "surface";
      id: number;
      /** Only with the first message about a surface: a canvas is handed over once. */
      canvas?: OffscreenCanvas;
      shape: SurfaceShape;
    }
  | { type: "forget"; id: number }
  | { type: "layout"; places: SurfacePlace[] }
  | { type: "pointer"; x: number; y: number; isOverControl: boolean }
  | { type: "throw" }
  | { type: "leave" }
  | { type: "run"; isRunning: boolean };

type MessageOf<Type extends SnowMessage["type"]> = Extract<
  SnowMessage,
  { type: Type }
>;

export type {
  EngineConfig,
  MessageOf,
  SnowMessage,
  SnowPalette,
  SurfacePlace,
  SurfaceShape,
};
