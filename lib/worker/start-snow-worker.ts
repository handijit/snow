import type { SnowMessage } from "../types/message.type";
import Engine from "./engine";

const dispatch = (engine: Engine, message: SnowMessage): void => {
  switch (message.type) {
    case "palette":
      return engine.setPalette(message);
    case "resize":
      return engine.resize(message);
    case "surface":
      return engine.setSurface(message);
    case "forget":
      return engine.forget(message);
    case "layout":
      return engine.setLayout(message);
    case "pointer":
      return engine.movePointer(message);
    case "throw":
      return engine.throwBall();
    case "leave":
      return engine.leave();
    case "run":
      return engine.run(message);
  }
};

/** Runs the snow in the worker that calls it: the whole content of the page's worker file. */
const startSnowWorker = (): void => {
  let engine: Engine | null = null;
  addEventListener("message", ({ data }: MessageEvent<SnowMessage>) => {
    if (data.type === "start") engine = new Engine(data);
    else if (engine) dispatch(engine, data);
  });
};

export default startSnowWorker;
