# @handijitcom/snow

[![npm version](https://img.shields.io/npm/v/@handijitcom/snow.svg)](https://www.npmjs.com/package/@handijitcom/snow)
[![license](https://img.shields.io/npm/l/@handijitcom/snow.svg)](./LICENSE)

Seasonal snow for a website that is there to be read. Crystals fall and drift with the pointer,
snow settles on the cards you choose, and what the pointer sweeps off a card becomes a snowball
that a click throws. Everything is computed and drawn in a web worker, so the page's own thread
stays free.

- **Off the main thread.** The page only measures the cards near the viewport, once per frame at
  most and only when something moved. Physics, painting and the ball run in the worker.
- **Small.** No dependency. The page entry is about 2.6 kB and the worker about 10.7 kB, minified
  and gzipped, and the worker is only fetched when the snow starts.
- **Adapts.** It drops flakes on a device that cannot keep up and rests in a hidden tab.
- **Polite.** It never catches a click, never sweeps on touch, fades the ball over a link or a
  button, and disappears while the visitor asks for less motion.
- **Your colours.** Falling flakes, settled snow and shadows come from your palette and follow a
  theme change without a restart.

## Table of contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Quick start](#quick-start)
- [When to use it](#when-to-use-it)
- [API reference](#api-reference)
- [Guides](#guides)
- [Behaviour](#behaviour)
- [Bundle size](#bundle-size)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [Releasing](#releasing)
- [License](#license)

## Requirements

- A browser with `OffscreenCanvas` and module workers. In any other, `createSnow` returns `null`
  and the page stays as it is.
- A bundler that builds `new Worker(new URL(…, import.meta.url))`: Vite, webpack 5, Turbopack.
- Node.js 24 or later to build; both entries can be imported on a server.

## Installation

```sh
npm install @handijitcom/snow
```

## Quick start

The worker file of your project holds one call:

```ts
// snow.worker.ts
import { startSnowWorker } from "@handijitcom/snow/worker";

startSnowWorker();
```

The page has two empty boxes. The snow falls in the first; settled snow lies in the second and
scrolls with the page:

```html
<div id="snow-surfaces" aria-hidden="true"></div>
<div id="snow-stage" aria-hidden="true"></div>
```

```css
#snow-stage {
  position: fixed;
  inset: 0;
  z-index: 150;
  pointer-events: none;
}
#snow-surfaces {
  position: absolute;
  top: 0;
  left: 0;
  width: 0;
  height: 0;
  z-index: 150;
  pointer-events: none;
}
```

```ts
import { createSnow } from "@handijitcom/snow";

const snow = createSnow({
  createWorker: () =>
    new Worker(new URL("./snow.worker.ts", import.meta.url), {
      type: "module",
    }),
  stage: document.querySelector<HTMLElement>("#snow-stage")!,
  surfaceLayer: document.querySelector<HTMLElement>("#snow-surfaces")!,
  surfaces: "[data-snow-surface]",
  palette: {
    flake: "#6b9bff",
    snow: "#ffffff",
    shade: "#8fb2ff",
    shadow: "#0a0f1e",
  },
});
```

## When to use it

Use it for a few weeks a year on pages with cards or panels that have a visible top edge. Do not
use it on a screen people work in for hours, and do not use it without a visible button that stops
it: moving content that starts by itself and lasts longer than five seconds needs one
([WCAG 2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html)).

## API reference

### `createSnow(options): SnowHandle | null`

Starts the snow. Returns `null` where the browser cannot draw in a worker; `createWorker` is not
called then.

| Option           | Type                     | Default  | Description                                                                 |
| ---------------- | ------------------------ | -------- | --------------------------------------------------------------------------- |
| `createWorker`   | `() => Worker`           | required | Makes the worker that runs `startSnowWorker()`.                             |
| `stage`          | `HTMLElement`            | required | The box the snow falls in, fixed over the viewport by your CSS.             |
| `surfaceLayer`   | `HTMLElement`            | required | A zero-size box, absolute at the page's top left corner.                    |
| `surfaces`       | `string`                 | none     | CSS selector of the elements snow settles on. Without it, snow only falls.  |
| `palette`        | `SnowPalette`            | required | Colours, each as `#rrggbb`.                                                 |
| `density`        | `number`                 | `1`      | Flakes per area, relative to the default.                                   |
| `depth`          | `number`                 | `16`     | Average depth of the settled snow, in CSS pixels.                           |
| `buildupSeconds` | `number`                 | `90`     | Seconds until the snow on a card is mostly built up.                        |
| `onError`        | `(error: Error) => void` | none     | Called once if the worker fails; the snow has already been removed by then. |

`SnowPalette` has four colours: `flake` (falling crystals; it must stand out from the background),
`snow` and `shade` (settled snow and the ball, in the light and in the shade), and `shadow` (what
the ball casts on the page). A colour in another form throws a `TypeError`. A `density`, `depth` or
`buildupSeconds` that is not a positive number means its default.

The returned handle:

- `setPalette(palette)` repaints falling and settled snow.
- `destroy()` ends the worker and removes every canvas, observer and listener. Calling it again
  does nothing.

### `startSnowWorker(): void` from `@handijitcom/snow/worker`

Listens for the page's messages. Call it once, in the worker.

### `isInSeason(season, date?): boolean` from `@handijitcom/snow/season`

```ts
import { isInSeason } from "@handijitcom/snow/season";

const winter = { start: "12-15", end: "01-05", timeZone: "Europe/Istanbul" };
isInSeason(winter, new Date("2026-12-31T12:00:00Z")); // true
isInSeason(winter, new Date("2027-01-06T12:00:00Z")); // false
```

Both days are included. An `end` before `start` crosses the new year. Without `timeZone` the days
are the device's own; without `date` it is now. The main entry exports it too. A day that is not `MM-DD` throws a `RangeError`.

## Guides

### Loading it only when it will be seen

Decide before you import: outside the season a visitor downloads only the date check. Take it from
`/season`, because a bundler keeps the whole main entry in one piece:

```ts
const isWanted =
  isInSeason(winter) &&
  !matchMedia("(prefers-reduced-motion: reduce)").matches &&
  localStorage.getItem("snow") !== "off";
if (isWanted) void import("./start-snow");
```

### React

Create it in an effect and return `destroy` from it. The handle survives client-side navigation:
new cards are found by themselves, and the snow of removed ones goes with them.

### Content security policy

A worker built by your bundler is served from your own origin: `worker-src 'self'` is enough. The
package uses no `eval`, no inline script and no `blob:` address.

## Behaviour

| Situation                               | What happens                                                                |
| --------------------------------------- | --------------------------------------------------------------------------- |
| Pointer moves fast                      | Nearby flakes are dragged along.                                            |
| Mouse or pen crosses settled snow       | The snow is swept into a ball, up to a radius of 56 px.                     |
| Primary click away from links and forms | The ball flies on with the speed of the hand and bursts where it lands.     |
| Pointer rests for five seconds          | The ball drops: the visitor is reading.                                     |
| Pointer is over a link, button or field | The ball fades to 30 %. Clicks always reach the page.                       |
| Touch                                   | Snow falls and settles; a finger only scrolls.                              |
| Card is narrower than 40 px             | It stays bare.                                                              |
| Card is cut by a sideways scroller      | Its snow is cut at the same edge.                                           |
| More than 40 cards near the viewport    | The first 40 carry snow; cards out of sight give their canvas to new ones.  |
| `prefers-reduced-motion` turned on      | Snow is hidden and stops at once; it comes back when the setting is undone. |
| Tab is hidden                           | Nothing runs.                                                               |

## Bundle size

| Entry                      | Loaded by          | Minified and gzipped |
| -------------------------- | ------------------ | -------------------- |
| `@handijitcom/snow`        | The page           | about 2.6 kB         |
| `@handijitcom/snow/season` | The page, all year | about 0.4 kB         |
| `@handijitcom/snow/worker` | The worker file    | about 10.7 kB        |

All ship as ES modules and CommonJS with type definitions.

## Troubleshooting

- **Snow lies beside the cards.** `surfaceLayer` must be `position: absolute` in the page's top
  left corner, without a transformed ancestor.
- **Nothing falls.** `stage` has no size, `createSnow` returned `null`, or the visitor prefers
  reduced motion.
- **Snow lies on something without an edge.** Name only elements whose top edge can be seen.

## Contributing

```sh
npm install
npm run verify
```

`verify` runs the linter, the layer rules, the type check, the tests at 100 % coverage, the build
and its checks, the size budgets, and a smoke test of the packed tarball.

## Releasing

Add the version to `CHANGELOG.md`, raise it in `package.json` and push `master`. The workflow
verifies, publishes to npm with provenance, tags the commit and creates the GitHub release.

## License

[MIT](./LICENSE)
