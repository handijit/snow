import typescript from "@rollup/plugin-typescript";
import { dts } from "rollup-plugin-dts";

// One build per entry and no chunk shared between them: the page never downloads the physics, the
// worker never downloads the page's side.
const ENTRIES = ["index", "season", "worker"];

// TypeScript alone downlevels to the tsconfig target; no Babel anywhere.
const ts = () =>
  typescript({ tsconfig: "./tsconfig.json", noEmitOnError: true });

const javascript = (entry) => ({
  input: `./lib/${entry}.ts`,
  output: [
    { file: `./build/${entry}.mjs`, format: "es", sourcemap: true },
    {
      file: `./build/${entry}.cjs`,
      format: "cjs",
      exports: "named",
      sourcemap: true,
    },
  ],
  plugins: [ts()],
});

// One bundled declaration per entry, written twice: TypeScript reads the format of a
// declaration file from its extension, so the ESM entry needs a .d.mts next to the .d.ts.
const declarations = (entry) => ({
  input: `./lib/${entry}.ts`,
  output: [
    { file: `./build/${entry}.d.ts`, format: "es" },
    { file: `./build/${entry}.d.mts`, format: "es" },
  ],
  plugins: [dts({ tsconfig: "./tsconfig.json" })],
});

export default [...ENTRIES.map(javascript), ...ENTRIES.map(declarations)];
