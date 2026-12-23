#!/bin/sh
# The gate measures the source; this measures the tarball a consumer installs. It packs the built
# package, installs the tarball into an empty project, loads every entry by their published names
# as ES modules and as CommonJS, and checks that the worker entry answers in a bare worker scope.
# Run it after `npm run build`.
set -e

ROOT="$(pwd)"
TARBALL="$ROOT/$(npm pack --silent | tail -n 1)"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"; rm -f "$TARBALL"' EXIT
cd "$WORK"
npm init -y >/dev/null
npm install --ignore-scripts --no-audit --no-fund --loglevel=error "$TARBALL"

cat > check.cjs <<'JS'
module.exports = ({ createSnow }, { isInSeason }, { startSnowWorker }, format) => {
  const season = { start: "12-15", end: "01-05", timeZone: "Europe/Istanbul" };
  const palette = { flake: "#6090ff", snow: "#ffffff", shade: "#80a0ff", shadow: "#0a0f1e" };
  if (!isInSeason(season, new Date("2026-12-31")) || isInSeason(season, new Date("2026-07-01")))
    throw new Error(`${format}: isInSeason is broken`);
  // Node has no canvas: the snow must step aside, not throw.
  if (createSnow({ palette }) !== null)
    throw new Error(`${format}: createSnow started without a page`);
  let type;
  globalThis.addEventListener = (name) => (type = name);
  startSnowWorker();
  if (type !== "message") throw new Error(`${format}: the worker does not listen`);
  console.log(`@handijitcom/snow and its /season, /worker entries: ${format} OK`);
};
JS
cat > esm.mjs <<'JS'
import * as page from "@handijitcom/snow";
import * as season from "@handijitcom/snow/season";
import * as worker from "@handijitcom/snow/worker";

import check from "./check.cjs";

check(page, season, worker, "ESM");
JS
cat > cjs.cjs <<'JS'
require("./check.cjs")(require("@handijitcom/snow"), require("@handijitcom/snow/season"), require("@handijitcom/snow/worker"), "CJS");
JS

node esm.mjs
node cjs.cjs
