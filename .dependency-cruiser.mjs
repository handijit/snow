import { library } from "@handijitcom/config/dependency-cruiser";

// The same layers as eslint.config.mjs, checked on the resolved paths: the page entry and the
// worker entry share only the message types and the constants both sides need.
export default library({
  layers: {
    shared: { path: "^lib/(shared|types)/", environment: "shared" },
    index: {
      path: "^lib/((index|season)\\.ts$|core/|modules/)",
      environment: "renderer",
    },
    worker: { path: "^lib/(worker\\.ts$|worker/)", environment: "renderer" },
  },
  entries: ["^lib/(index|season|worker)\\.ts$"],
});
