// Checks the built entries the way a process loads them: each entry stands alone (no dependency, no
// other entry), loads without a page or a worker scope, ES modules and CommonJS export the same
// names, and every path package.json promises exists.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const ENTRIES = ["index", "season", "worker"];

// Statements only, at the start of a line as Rollup writes them: a comment that mentions
// `from "@handijitcom/snow/worker"` is no import.
const IMPORT_PATTERNS = [
  /^(?:import|export)\b[^;]*?\bfrom\s*["']([^"'\s]+)["']/gm,
  /^import\s*["']([^"'\s]+)["']/gm,
  /\bimport\(\s*["']([^"'\s]+)["']\s*\)/g,
  /\brequire\(\s*["']([^"'\s]+)["']\s*\)/g,
];

const importsOf = (file) => {
  const source = readFileSync(file, "utf8");
  const found = new Set();
  for (const pattern of IMPORT_PATTERNS) {
    for (const match of source.matchAll(pattern)) found.add(match[1]);
  }
  return [...found];
};

const failures = [];
const fail = (message) => failures.push(message);

for (const entry of ENTRIES) {
  for (const extension of ["mjs", "cjs"]) {
    const file = `build/${entry}.${extension}`;
    if (!existsSync(file)) {
      fail(`${file} is missing; run "npm run build" first`);
      continue;
    }
    for (const specifier of importsOf(file)) {
      fail(`${file} imports "${specifier}"; an entry stands alone`);
    }
  }
}

const require = createRequire(import.meta.url);
for (const entry of ENTRIES) {
  const esmNames = Object.keys(
    await import(pathToFileURL(`build/${entry}.mjs`).href)
  ).sort();
  const cjsNames = Object.keys(require(`../build/${entry}.cjs`)).sort();
  if (JSON.stringify(esmNames) !== JSON.stringify(cjsNames)) {
    fail(
      `build/${entry}: ES module exports [${esmNames}] but CommonJS exports [${cjsNames}]`
    );
  }
}

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const promised = new Set([manifest.main, manifest.module, manifest.types]);
const collect = (target) => {
  if (typeof target === "string") promised.add(target);
  else if (target !== null && typeof target === "object") {
    Object.values(target).forEach(collect);
  }
};
collect(manifest.exports);
collect(manifest.typesVersions);
for (const path of promised) {
  if (!existsSync(path))
    fail(`package.json promises ${path}, which the build lacks`);
}

if (failures.length > 0) {
  for (const message of failures) console.error(`verify-build: ${message}`);
  process.exit(1);
}
console.log(
  `verify-build: ${ENTRIES.length} entries, ${promised.size} promised paths OK`
);
