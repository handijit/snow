// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSnow, type SnowOptions } from "../lib";
import { createPage, place } from "./support/page";

const PALETTE = {
  flake: "#6090ff",
  snow: "#ffffff",
  shade: "#80a0ff",
  shadow: "#0a0f1e",
};
const CARD = { left: 100, top: 300, width: 300, height: 200 };
/** Observers of the page's elements report after the current task. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

let page: ReturnType<typeof createPage>;
let snow: ReturnType<typeof createSnow> = null;

const start = (options: Partial<SnowOptions> = {}) => {
  snow = createSnow({
    createWorker: () => page.worker as unknown as Worker,
    stage: page.stage,
    surfaceLayer: page.surfaceLayer,
    surfaces: "[data-snow]",
    palette: PALETTE,
    ...options,
  });
  return snow!;
};

const pointer = (
  type: string,
  target: EventTarget,
  init: PointerEventInit = {}
): void => {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, pointerType: "mouse", ...init })
  );
};

beforeEach(() => {
  page = createPage();
});

afterEach(() => {
  snow?.destroy();
  snow = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("start", () => {
  it("hands the canvas over with the defaults and starts the snow", () => {
    start();
    const [message] = page.worker.of("start");
    expect(message.palette).toEqual(PALETTE);
    expect(message.config).toMatchObject({
      density: 1,
      depth: 16,
      buildupSeconds: 90,
    });
    expect(page.worker.transfers[0]).toEqual([message.canvas]);
    expect(page.worker.of("resize")).toEqual([
      {
        type: "resize",
        width: 1000,
        height: 800,
        ratio: 2,
        columns: 2000,
        rows: 1600,
      },
    ]);
    expect(page.worker.of("run")).toEqual([{ type: "run", isRunning: true }]);
    const canvas = page.stage.querySelector("canvas")!;
    expect(canvas.getAttribute("aria-hidden")).toBe("true");
    expect(canvas.style.pointerEvents).toBe("none");
  });

  it.each([
    [2, 0.5],
    [8, 1],
  ])("starts a device of %i cores with quality %d", (cores, quality) => {
    vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(cores);
    start({ density: 0.5, depth: 10, buildupSeconds: 30 });
    expect(page.worker.of("start")[0].config).toEqual({
      density: 0.5,
      depth: 10,
      buildupSeconds: 30,
      quality,
    });
  });

  it("falls back to the default for a number that makes no sense", () => {
    start({ density: Number.NaN, depth: -4, buildupSeconds: 0 });
    expect(page.worker.of("start")[0].config).toMatchObject({
      density: 1,
      depth: 16,
      buildupSeconds: 90,
    });
  });

  it("refuses a colour it cannot read", () => {
    expect(() => start({ palette: { ...PALETTE, snow: "white" } })).toThrow(
      'createSnow: palette.snow must be a "#rrggbb" colour, received "white"'
    );
    const running = start();
    expect(() => running.setPalette({ ...PALETTE, flake: "#fff" })).toThrow(
      TypeError
    );
  });

  it("returns null and asks for no worker where the browser cannot draw in one", () => {
    const createWorker = vi.fn<() => Worker>();
    Reflect.deleteProperty(
      HTMLCanvasElement.prototype,
      "transferControlToOffscreen"
    );
    expect(
      createSnow({
        createWorker,
        stage: page.stage,
        surfaceLayer: page.surfaceLayer,
        palette: PALETTE,
      })
    ).toBeNull();
    vi.stubGlobal("Worker", undefined);
    expect(
      createSnow({
        createWorker,
        stage: page.stage,
        surfaceLayer: page.surfaceLayer,
        palette: PALETTE,
      })
    ).toBeNull();
    expect(createWorker).not.toHaveBeenCalled();
    expect(page.stage.childElementCount).toBe(0);
  });

  it("limits the picture on a very large screen and waits for a stage of no size", () => {
    page.stageSize.clientWidth = 0;
    start();
    expect(page.worker.of("resize")).toHaveLength(0);
    Object.assign(page.stageSize, { clientWidth: 4000, clientHeight: 2000 });
    page.resizes[0].notify([]);
    const [{ columns, rows }] = page.worker.of("resize");
    expect(columns * rows).toBeLessThanOrEqual(5.01e6);
  });
});

describe("surfaces", () => {
  it("lays a canvas over the top edge of a card near the viewport", () => {
    const card = page.addCard(CARD);
    card.style.borderTopLeftRadius = "12px";
    start();
    page.see([card]);
    const [{ shape, canvas }] = page.worker.of("surface");
    expect(shape).toMatchObject({
      width: 300,
      ratio: 2,
      radiusLeft: 12,
      radiusRight: 0,
      overLeft: 9,
      overRight: 9,
      columns: 636,
    });
    expect(canvas).toBeDefined();
    const [strip] = page.strips();
    // Left of the card by the overhang; below the layer's own corner, above the card by the head.
    expect(strip.style.transform).toBe("translate(91px, 358px)");
    expect(strip.style.width).toBe("318px");
    expect(page.worker.of("layout").at(-1)).toEqual({
      type: "layout",
      places: [{ id: 1, x: 100, y: 300, height: 200 }],
    });
  });

  it("never reaches past the sides of the viewport", () => {
    const card = page.addCard({ ...CARD, left: 4, width: 992 });
    start();
    page.see([card]);
    expect(page.worker.of("surface")[0].shape).toMatchObject({
      overLeft: 0,
      overRight: 0,
    });
  });

  it("skips a card too narrow for snow", () => {
    const card = page.addCard({ ...CARD, width: 30 });
    start();
    page.see([card]);
    expect(page.strips()).toHaveLength(0);
  });

  it("follows a card that moved and reshapes one that changed size", () => {
    const card = page.addCard(CARD);
    start();
    page.see([card]);
    place(card, { ...CARD, top: 200 });
    document.dispatchEvent(new Event("scroll"));
    document.dispatchEvent(new Event("scroll"));
    page.flush();
    expect(page.strips()[0].style.transform).toBe("translate(91px, 258px)");
    expect(page.worker.of("surface")).toHaveLength(1);

    place(card, { ...CARD, width: 400 });
    page.resizes[0].notify([]);
    page.flush();
    const [, second] = page.worker.of("surface");
    expect(second).toMatchObject({ id: 1, shape: { width: 400 } });
    expect(second.canvas).toBeUndefined();
    expect(page.strips()).toHaveLength(1);
  });

  it("cuts the snow where a sideways rail cuts the card", () => {
    const rail = document.createElement("div");
    rail.style.overflowX = "auto";
    place(rail, { left: 50, top: 300, width: 500, height: 200 });
    const list = document.createElement("div");
    rail.append(list);
    document.body.append(rail);
    const cards = [-200, 100, 400].map((left) =>
      page.addCard({ ...CARD, left }, list)
    );
    start();
    page.see(cards);
    expect(page.strips().map(({ style }) => style.clipPath)).toEqual([
      // Off the viewport's left side there is no overhang.
      "inset(0px 0px 0px 250px)",
      "inset(0px)",
      "inset(0px 159px 0px 0px)",
    ]);
  });

  it("hides the snow of a card that left and shows it again", () => {
    const card = page.addCard(CARD);
    start();
    page.see([card]);
    page.see([card], false);
    expect(page.strips()[0].style.display).toBe("none");
    expect(page.worker.of("layout").at(-1)?.places).toEqual([]);
    page.see([card]);
    expect(page.strips()[0].style.display).toBe("");
  });

  it("finds cards added later and forgets removed ones", async () => {
    const [kept, first, second] = [CARD, CARD, CARD].map((box) =>
      page.addCard(box)
    );
    start();
    page.see([first]);
    first.remove();
    second.remove();
    const added = page.addCard(CARD);
    await settle();
    page.flush();
    expect(page.worker.of("forget")).toEqual([{ type: "forget", id: 1 }]);
    expect(page.strips()).toHaveLength(0);
    expect([...page.intersections[0].targets]).toEqual([kept, added]);
  });

  it("does not answer to its own canvases", async () => {
    const card = page.addCard(CARD);
    start();
    page.see([card]);
    await settle();
    expect(page.hasFrame()).toBe(false);
  });

  it("gives the canvases of cards out of sight to new ones, forty at most", () => {
    const cards = Array.from({ length: 42 }, () => page.addCard(CARD));
    start();
    page.see(cards.slice(0, 40));
    page.see(cards.slice(40, 41));
    expect(page.strips()).toHaveLength(40);
    expect(page.worker.of("forget")).toHaveLength(0);
    page.see(cards.slice(5, 6), false);
    page.see(cards.slice(40, 41));
    expect(page.strips()).toHaveLength(40);
    expect(page.worker.of("forget")).toEqual([{ type: "forget", id: 6 }]);
  });

  it("only lets it fall without a selector", () => {
    page.addCard(CARD);
    start({ surfaces: undefined });
    expect(page.hasFrame()).toBe(false);
    pointer("pointerdown", document.body);
    expect(page.worker.of("throw")).toHaveLength(0);
  });
});

describe("pointer", () => {
  it("reports the mouse and whether it is over a control", () => {
    document.body.insertAdjacentHTML("beforeend", "<a href='#'><b>x</b></a>");
    start();
    pointer("pointermove", document.body, { clientX: 10, clientY: 20 });
    pointer("pointermove", document.querySelector("b")!, { clientX: 30 });
    pointer("pointermove", window);
    expect(page.worker.of("pointer")).toEqual([
      { type: "pointer", x: 10, y: 20, isOverControl: false },
      { type: "pointer", x: 30, y: 0, isOverControl: true },
      { type: "pointer", x: 0, y: 0, isOverControl: false },
    ]);
  });

  it("throws on a primary click beside controls and lets go when it leaves", () => {
    document.body.insertAdjacentHTML("beforeend", "<button>x</button>");
    start();
    pointer("pointerdown", document.querySelector("button")!);
    pointer("pointerdown", document.body, { button: 2 });
    expect(page.worker.of("throw")).toHaveLength(0);
    pointer("pointerdown", document.body);
    expect(page.worker.of("throw")).toHaveLength(1);
    pointer("pointerleave", document.documentElement);
    expect(page.worker.of("leave")).toHaveLength(1);
  });

  it("leaves a finger alone", () => {
    start();
    pointer("pointermove", document.body, { pointerType: "touch" });
    pointer("pointerdown", document.body, { pointerType: "touch" });
    expect(page.worker.of("pointer")).toHaveLength(0);
    expect(page.worker.of("throw")).toHaveLength(0);
  });
});

describe("life", () => {
  it("rests while the page is hidden", () => {
    start();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(page.worker.of("run").at(-1)?.isRunning).toBe(false);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(page.worker.of("run").at(-1)?.isRunning).toBe(true);
  });

  it("disappears while the visitor asks for less motion", () => {
    start();
    page.motion.matches = true;
    page.motion.dispatchEvent(new Event("change"));
    expect(page.worker.of("run").at(-1)?.isRunning).toBe(false);
    expect(page.stage.style.display).toBe("none");
    expect(page.surfaceLayer.style.display).toBe("none");
  });

  it("passes a new palette on", () => {
    const palette = { ...PALETTE, flake: "#f8fafc" };
    start().setPalette(palette);
    expect(page.worker.of("palette")).toEqual([{ type: "palette", palette }]);
  });

  it("removes itself and tells the page when the worker fails", () => {
    const onError = vi.fn<(error: Error) => void>();
    start({ onError });
    const event = new ErrorEvent("error", {
      message: "boom",
      cancelable: true,
    });
    page.worker.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onError).toHaveBeenCalledExactlyOnceWith(
      new Error("snow: the worker failed: boom")
    );
    expect(page.worker.isTerminated).toBe(true);
    expect(page.stage.childElementCount).toBe(0);
  });

  it("fails quietly without a callback", () => {
    start();
    page.worker.dispatchEvent(new ErrorEvent("error", { message: "boom" }));
    expect(page.worker.isTerminated).toBe(true);
  });

  it("leaves nothing behind", async () => {
    const card = page.addCard(CARD);
    const running = start();
    page.see([card]);
    document.dispatchEvent(new Event("scroll"));
    running.destroy();
    running.destroy();
    expect(page.worker.isTerminated).toBe(true);
    expect(document.querySelectorAll("canvas")).toHaveLength(0);
    expect(page.hasFrame()).toBe(false);
    expect(page.intersections[0].targets.size).toBe(0);
    expect(page.resizes[0].targets.size).toBe(0);
    const count = page.worker.messages.length;
    pointer("pointermove", document.body);
    pointer("pointerdown", document.body);
    document.dispatchEvent(new Event("scroll"));
    document.dispatchEvent(new Event("visibilitychange"));
    page.motion.dispatchEvent(new Event("change"));
    page.addCard(CARD);
    await settle();
    expect(page.worker.messages).toHaveLength(count);
    expect(page.hasFrame()).toBe(false);
  });
});
