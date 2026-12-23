# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.1.0] - 2026-12-23

### Added

- `@handijitcom/snow/season`: `isInSeason` alone. A page that checks the date all year round no
  longer carries the code of the snow itself. The main entry still exports it.

## [1.0.0] - 2026-12-23

First release.

### Added

- `createSnow`: snowfall over a page, drawn in a web worker. Flakes drift with the pointer, snow
  settles on the elements a selector names, and what the pointer sweeps up becomes a snowball to
  throw. `setPalette` follows the page's theme, `destroy` leaves nothing behind.
- `startSnowWorker` (`@handijitcom/snow/worker`): the whole content of the page's worker file.
- `isInSeason`: whether today falls in a season that returns every year, across the new year and
  in a given time zone.

[Unreleased]: https://github.com/handijit/snow/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/handijit/snow/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/handijit/snow/releases/tag/v1.0.0
