import type { SnowPalette } from "./message.type";

type SnowOptions = {
  /** Makes the worker that runs `startSnowWorker()` from `@handijitcom/snow/worker`. */
  createWorker: () => Worker;
  /** The box the snow falls in, fixed over the viewport by the page's own CSS. */
  stage: HTMLElement;
  /** A zero-size box, absolute at the page's top left corner: settled snow scrolls with the page. */
  surfaceLayer: HTMLElement;
  /** CSS selector of the elements snow settles on. Without it snow only falls. */
  surfaces?: string;
  /** Colours of the snow. */
  palette: SnowPalette;
  /** Flakes per area, relative to the default. Default 1. */
  density?: number;
  /** Average depth of the settled snow, in CSS pixels. Default 16. */
  depth?: number;
  /** Seconds until the snow on a surface is mostly built up. Default 90. */
  buildupSeconds?: number;
  /** Called once if the worker fails; the snow has already been removed by then. */
  onError?: (error: Error) => void;
};

type SnowHandle = {
  /** Repaints falling and settled snow, e.g. when the page's theme changes. */
  setPalette: (palette: SnowPalette) => void;
  /** Ends the worker and removes every canvas and listener. */
  destroy: () => void;
};

export type { SnowHandle, SnowOptions };
