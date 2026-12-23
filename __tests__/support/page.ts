import { vi } from "vitest";

import type { SnowMessage } from "../../lib/types/message.type";

type Box = { left: number; top: number; width: number; height: number };

/** jsdom lays nothing out: an element is where the test puts it. */
const place = (element: Element, { left, top, width, height }: Box): void => {
  element.getBoundingClientRect = () => new DOMRect(left, top, width, height);
};

class FakeWorker extends EventTarget {
  messages: SnowMessage[] = [];
  transfers: Transferable[][] = [];
  isTerminated = false;

  postMessage(message: SnowMessage, transfer: Transferable[]): void {
    this.messages.push(message);
    this.transfers.push(transfer);
  }

  terminate(): void {
    this.isTerminated = true;
  }

  of<Type extends SnowMessage["type"]>(type: Type) {
    return this.messages.filter(
      (message): message is Extract<SnowMessage, { type: Type }> =>
        message.type === type
    );
  }
}

type Observer<Entry> = {
  targets: Set<Element>;
  notify: (entries: Entry[]) => void;
};

/** Stands in for an observer jsdom lacks; the test says when it has seen something. */
const createObserver = <Entry>() => {
  const made: Observer<Entry>[] = [];
  class FakeObserver {
    targets = new Set<Element>();
    constructor(readonly notify: (entries: Entry[]) => void) {
      made.push(this);
    }
    observe(target: Element): void {
      this.targets.add(target);
    }
    unobserve(target: Element): void {
      this.targets.delete(target);
    }
    disconnect(): void {
      this.targets.clear();
    }
  }
  return { FakeObserver, made };
};

/** A page the snow can run on: what jsdom lacks, and a stage of 1000 × 800. */
const createPage = () => {
  const intersections = createObserver<{
    target: Element;
    isIntersecting: boolean;
  }>();
  const resizes = createObserver<never>();
  const motion = Object.assign(new EventTarget(), { matches: false });
  const worker = new FakeWorker();
  let frame: (() => void) | null = null;

  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("IntersectionObserver", intersections.FakeObserver);
  vi.stubGlobal("ResizeObserver", resizes.FakeObserver);
  vi.stubGlobal("matchMedia", () => motion);
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => (frame = null));
  vi.stubGlobal("devicePixelRatio", 2);
  Object.defineProperty(
    HTMLCanvasElement.prototype,
    "transferControlToOffscreen",
    { configurable: true, value: () => ({}) }
  );
  Object.defineProperty(document.documentElement, "clientWidth", {
    configurable: true,
    value: 1000,
  });

  document.body.innerHTML = '<div id="stage"></div><div id="layer"></div>';
  const [stage, surfaceLayer] = document.body.children as unknown as [
    HTMLElement,
    HTMLElement,
  ];
  const stageSize = { clientWidth: 1000, clientHeight: 800 };
  for (const side of ["clientWidth", "clientHeight"] as const)
    Object.defineProperty(stage, side, { get: () => stageSize[side] });
  place(stage, { left: 0, top: 0, width: 1000, height: 800 });
  place(surfaceLayer, { left: 0, top: -100, width: 0, height: 0 });

  const addCard = (box: Box, parent: Element = document.body): HTMLElement => {
    const card = document.createElement("div");
    card.dataset.snow = "";
    place(card, box);
    parent.append(card);
    return card;
  };
  const flush = (): void => {
    const due = frame;
    frame = null;
    due?.();
  };
  /** Tells that cards came near the viewport or left it, and runs the frame that follows. */
  const see = (cards: Element[], isIntersecting = true): void => {
    const [observer] = intersections.made;
    observer.notify(cards.map((target) => ({ target, isIntersecting })));
    flush();
  };
  const strips = (): HTMLCanvasElement[] => [
    ...surfaceLayer.querySelectorAll("canvas"),
  ];

  return {
    addCard,
    flush,
    hasFrame: () => frame !== null,
    intersections: intersections.made,
    motion,
    resizes: resizes.made,
    see,
    stage,
    stageSize,
    strips,
    surfaceLayer,
    worker,
  };
};

export { createPage, FakeWorker, place };
