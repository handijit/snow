import { headOf } from "../shared/snow.constants";
import type {
  SnowMessage,
  SnowPalette,
  SurfacePlace,
  SurfaceShape,
} from "../types/message.type";
import type { SnowHandle, SnowOptions } from "../types/snow-options.type";

const DEFAULT_DENSITY = 1;
const DEFAULT_DEPTH = 16;
const DEFAULT_BUILDUP_SECONDS = 90;
const MAX_PIXEL_RATIO = 2;
const MAX_STAGE_PIXELS = 5e6;
/** Surfaces with a canvas of their own; past this the ones out of sight give theirs up. */
const MAX_SURFACES = 40;
const MIN_SURFACE_WIDTH = 40;
/** How far snow reaches past a card's side, in CSS pixels, where the page has room for it. */
const OVERHANG = 9;
/** Surfaces this close to the viewport are already snowed on. */
const NEARBY = "200px";
const INTERACTIVE =
  'a, button, input, select, textarea, label, summary, [role="button"], [contenteditable="true"]';
const COLOR_PATTERN = /^#[\da-f]{6}$/i;
const COLOR_ROLES = ["flake", "snow", "shade", "shadow"] as const;

type Tracked = {
  id: number;
  canvas: HTMLCanvasElement;
  shape: SurfaceShape;
  left: number;
  top: number;
};

const positiveOr = (value: number | undefined, fallback: number): number =>
  value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;

const assertPalette = (palette: SnowPalette): void => {
  for (const role of COLOR_ROLES) {
    if (!COLOR_PATTERN.test(palette[role])) {
      throw new TypeError(
        `createSnow: palette.${role} must be a "#rrggbb" colour, received "${palette[role]}"`
      );
    }
  }
};

const isSupported = (): boolean =>
  typeof Worker !== "undefined" &&
  typeof HTMLCanvasElement !== "undefined" &&
  "transferControlToOffscreen" in HTMLCanvasElement.prototype;

const createCanvas = (parent: HTMLElement): HTMLCanvasElement => {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "absolute",
    top: "0",
    left: "0",
    maxWidth: "none",
    maxHeight: "none",
    pointerEvents: "none",
  });
  parent.append(canvas);
  return canvas;
};

// Not the `hidden` attribute: any `display` rule of the page would win over it.
const setShown = (element: HTMLElement, isShown: boolean): void => {
  element.style.display = isShown ? "" : "none";
};

const isControl = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(INTERACTIVE) !== null;

/** The rail an element scrolls sideways in, if any: its snow ends where the rail does. */
const findRail = (element: Element): Element | null => {
  let parent = element.parentElement;
  while (parent && parent !== document.body) {
    if (/auto|scroll/.test(getComputedStyle(parent).overflowX)) return parent;
    parent = parent.parentElement;
  }
  return null;
};

/**
 * The part of a canvas that shows between the sides of its rail, as a `clip-path`. A card the rail
 * cuts through ends with it; one that fits keeps its overhang.
 */
const clipBetween = (
  { left, right }: DOMRect,
  { overLeft, overRight }: SurfaceShape,
  rail: DOMRect
): string => {
  const cutLeft = left < rail.left - 1 ? rail.left - left + overLeft : 0;
  const cutRight = right > rail.right + 1 ? right - rail.right + overRight : 0;
  return `inset(0 ${cutRight}px 0 ${cutLeft}px)`;
};

const describe = (
  element: Element,
  rect: DOMRect,
  ratio: number,
  depth: number
): SurfaceShape => {
  const style = getComputedStyle(element);
  const viewport = document.documentElement.clientWidth;
  const limit = Math.min(rect.width, rect.height) / 2;
  const radiusLeft = Math.min(
    Number.parseFloat(style.borderTopLeftRadius) || 0,
    limit
  );
  const radiusRight = Math.min(
    Number.parseFloat(style.borderTopRightRadius) || 0,
    limit
  );
  // At the viewport's side the overhang would make the page scroll sideways.
  const overLeft = rect.left >= OVERHANG ? OVERHANG : 0;
  const overRight = rect.right + OVERHANG <= viewport ? OVERHANG : 0;
  const tail = Math.ceil(depth + Math.max(radiusLeft, radiusRight) / 2 + 6);
  return {
    width: rect.width,
    ratio,
    radiusLeft,
    radiusRight,
    overLeft,
    overRight,
    columns: Math.ceil((rect.width + overLeft + overRight) * ratio),
    rows: Math.ceil((headOf(depth) + tail) * ratio),
  };
};

/**
 * Starts the snow on the page and returns its handle, or `null` where the browser cannot draw in
 * a worker: the page then simply stays without snow.
 */
const createSnow = ({
  createWorker,
  stage,
  surfaceLayer,
  surfaces,
  palette,
  density,
  depth: wantedDepth,
  buildupSeconds,
  onError,
}: SnowOptions): SnowHandle | null => {
  assertPalette(palette);
  if (!isSupported()) return null;

  const depth = positiveOr(wantedDepth, DEFAULT_DEPTH);
  const head = headOf(depth);
  const listeners = new AbortController();
  const { signal } = listeners;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const tracked = new Map<Element, Tracked>();
  const observed = new Set<Element>();
  const nearby = new Set<Element>();
  const rails = new WeakMap<Element, Element | null>();
  let nextId = 1;
  let frameId = 0;
  let isStale = false;

  const worker = createWorker();
  const send = (message: SnowMessage, transfer: Transferable[] = []): void =>
    worker.postMessage(message, transfer);

  const canvas = createCanvas(stage);
  Object.assign(canvas.style, { width: "100%", height: "100%" });
  const offscreen = canvas.transferControlToOffscreen();
  send(
    {
      type: "start",
      canvas: offscreen,
      palette,
      config: {
        density: positiveOr(density, DEFAULT_DENSITY),
        depth,
        buildupSeconds: positiveOr(buildupSeconds, DEFAULT_BUILDUP_SECONDS),
        quality: navigator.hardwareConcurrency <= 2 ? 0.5 : 1,
      },
    },
    [offscreen]
  );

  const pixelRatio = (): number =>
    Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);

  const forget = (element: Element, { id, canvas: strip }: Tracked): void => {
    strip.remove();
    tracked.delete(element);
    send({ type: "forget", id });
  };

  /** Makes room for one more canvas, or tells that every one is in use. */
  const hasRoom = (): boolean => {
    if (tracked.size < MAX_SURFACES) return true;
    for (const [element, entry] of tracked) {
      if (nearby.has(element)) continue;
      forget(element, entry);
      return true;
    }
    return false;
  };

  /** The element's canvas, made or reshaped when the element is new or has another size. */
  const track = (element: Element, rect: DOMRect): Tracked | null => {
    const ratio = pixelRatio();
    const known = tracked.get(element);
    if (
      known &&
      Math.abs(known.shape.width - rect.width) <= 1 &&
      known.shape.ratio === ratio
    ) {
      return known;
    }
    if (!known && !hasRoom()) return null;
    const shape = describe(element, rect, ratio, depth);
    const entry = known ?? {
      id: nextId++,
      canvas: createCanvas(surfaceLayer),
      shape,
      left: Number.NaN,
      top: Number.NaN,
    };
    entry.shape = shape;
    entry.canvas.style.width = `${shape.columns / ratio}px`;
    entry.canvas.style.height = `${shape.rows / ratio}px`;
    if (known) {
      send({ type: "surface", id: entry.id, shape });
    } else {
      tracked.set(element, entry);
      const strip = entry.canvas.transferControlToOffscreen();
      send({ type: "surface", id: entry.id, canvas: strip, shape }, [strip]);
    }
    return entry;
  };

  const layout = (): void => {
    const stageRect = stage.getBoundingClientRect();
    const layerRect = surfaceLayer.getBoundingClientRect();
    const ratio = pixelRatio();
    const snap = (value: number): number => Math.round(value * ratio) / ratio;
    // Every read comes before the first write, so the browser lays the page out once.
    const measured = [...nearby].map((element) => {
      return {
        element,
        rect: element.getBoundingClientRect(),
        railRect: rails.get(element)?.getBoundingClientRect(),
      };
    });
    const places: SurfacePlace[] = [];
    for (const { element, rect, railRect } of measured) {
      if (rect.width < MIN_SURFACE_WIDTH) continue;
      const entry = track(element, rect);
      if (!entry) continue;
      const left = snap(rect.left - layerRect.left) - entry.shape.overLeft;
      const top = snap(rect.top - layerRect.top) - head;
      if (left !== entry.left || top !== entry.top) {
        entry.left = left;
        entry.top = top;
        entry.canvas.style.transform = `translate(${left}px, ${top}px)`;
      }
      if (railRect) {
        entry.canvas.style.clipPath = clipBetween(rect, entry.shape, railRect);
      }
      places.push({
        id: entry.id,
        x: rect.left - stageRect.left,
        y: rect.top - stageRect.top,
        height: rect.height,
      });
    }
    send({ type: "layout", places });
  };

  const collect = (selector: string): void => {
    const current = new Set(document.querySelectorAll(selector));
    for (const element of observed) {
      if (current.has(element)) continue;
      visibility.unobserve(element);
      observed.delete(element);
      nearby.delete(element);
      const entry = tracked.get(element);
      if (entry) forget(element, entry);
    }
    for (const element of current) {
      if (observed.has(element)) continue;
      observed.add(element);
      visibility.observe(element);
    }
  };

  /** Measures once in the next frame, however many events ask for it. */
  const schedule = (): void => {
    if (!surfaces || frameId) return;
    frameId = requestAnimationFrame(() => {
      frameId = 0;
      if (isStale) collect(surfaces);
      isStale = false;
      layout();
    });
  };

  const visibility = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) {
          nearby.add(target);
          rails.set(target, findRail(target));
        } else {
          nearby.delete(target);
        }
        const entry = tracked.get(target);
        // Snow on a card that was hidden (a closed tab, a filter) must not stay behind in the air.
        if (entry) setShown(entry.canvas, isIntersecting);
      }
      schedule();
    },
    { rootMargin: NEARBY }
  );

  const resize = (): void => {
    const { clientWidth: width, clientHeight: height } = stage;
    if (width === 0 || height === 0) return;
    const ratio = Math.min(
      pixelRatio(),
      Math.sqrt(MAX_STAGE_PIXELS / (width * height))
    );
    send({
      type: "resize",
      width,
      height,
      ratio,
      columns: Math.round(width * ratio),
      rows: Math.round(height * ratio),
    });
    schedule();
  };

  const syncRunning = (): void => {
    setShown(stage, !reducedMotion.matches);
    setShown(surfaceLayer, !reducedMotion.matches);
    send({
      type: "run",
      isRunning: !reducedMotion.matches && !document.hidden,
    });
  };

  const sizes = new ResizeObserver(resize);
  const changes = new MutationObserver((records) => {
    const isOwn = records.every(({ target }) => target === surfaceLayer);
    if (isOwn) return;
    isStale = true;
    schedule();
  });

  const destroy = (): void => {
    listeners.abort();
    cancelAnimationFrame(frameId);
    visibility.disconnect();
    sizes.disconnect();
    changes.disconnect();
    worker.terminate();
    canvas.remove();
    for (const { canvas: strip } of tracked.values()) strip.remove();
    tracked.clear();
    setShown(stage, true);
    setShown(surfaceLayer, true);
  };

  worker.addEventListener(
    "error",
    (event) => {
      event.preventDefault();
      destroy();
      onError?.(new Error(`snow: the worker failed: ${event.message}`));
    },
    { signal }
  );

  resize();
  sizes.observe(stage);
  reducedMotion.addEventListener("change", syncRunning, { signal });
  document.addEventListener("visibilitychange", syncRunning, { signal });
  window.addEventListener(
    "pointermove",
    (event) => {
      // A finger scrolls; it must not sweep snow or stir the air on its way.
      if (event.pointerType === "touch") return;
      const { left, top } = stage.getBoundingClientRect();
      send({
        type: "pointer",
        x: event.clientX - left,
        y: event.clientY - top,
        isOverControl: isControl(event.target),
      });
    },
    { passive: true, signal }
  );
  document.documentElement.addEventListener(
    "pointerleave",
    () => send({ type: "leave" }),
    { signal }
  );
  if (surfaces) {
    window.addEventListener(
      "pointerdown",
      (event) => {
        const isPrimary = event.pointerType !== "touch" && event.button === 0;
        if (isPrimary && !isControl(event.target)) send({ type: "throw" });
      },
      { passive: true, signal }
    );
    document.addEventListener("scroll", schedule, {
      passive: true,
      capture: true,
      signal,
    });
    // The page grows and shrinks without a change in its elements: an opened answer, a late image.
    sizes.observe(document.body);
    changes.observe(document.body, { childList: true, subtree: true });
    collect(surfaces);
  }
  syncRunning();

  return {
    setPalette: (next) => {
      assertPalette(next);
      send({ type: "palette", palette: next });
    },
    destroy,
  };
};

export default createSnow;
