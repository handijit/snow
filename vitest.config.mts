import { library } from "@handijitcom/config/vitest";

// The worker's side runs in node with a stand-in canvas, the page's side in jsdom, at 100 %
// coverage. The logic-free entries and the type-only files are measured by the surface test.
export default library({
  barrels: ["lib/index.ts", "lib/season.ts", "lib/worker.ts", "lib/types/**"],
});
