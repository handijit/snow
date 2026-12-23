import { library } from "@handijitcom/config/eslint";

export default [
  ...library({
    rootDir: import.meta.dirname,
    layers: {
      // The page's side: finds the cards, measures them and tells the worker.
      index: {
        environment: "renderer",
        files: [
          "lib/index.ts",
          "lib/core/**/*.ts",
          "lib/modules/**/*.ts",
          "lib/shared/**/*.ts",
          "lib/types/**/*.ts",
        ],
        zod: "forbid",
        restrict: [
          {
            group: ["../worker", "../worker/*", "./worker", "./worker/*"],
            message: "The page must not download the worker's code.",
          },
        ],
      },
      // The worker: physics and drawing, without a page.
      worker: {
        environment: "renderer",
        files: ["lib/worker.ts", "lib/worker/**/*.ts"],
        zod: "forbid",
        restrict: [
          {
            group: ["../core/*", "../modules/*", "../index"],
            message: "The worker has no page: it takes messages only.",
          },
        ],
      },
    },
  }),
  {
    files: ["scripts/**/*.mjs"],
    rules: { "no-console": "off" },
  },
];
