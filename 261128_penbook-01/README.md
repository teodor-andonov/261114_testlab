# Penbook — Prototype 01

A fresh, independent, browser-only composition foundation. This is experimental software; all current documents are disposable.

**Current checkpoint:** Stage 06 — real demo documents and integration evaluation, version 0.0.7. Open Demo documents… to edit a shipped file copy, or download the actual HTML/JSON.

## Development

From this folder, with Node.js 22+ and Python 3:

```sh
npm test
npm run check
npm run serve:tests
```

Open `http://localhost:8080/` for the authoring interface. Choose a sample or blank document, switch modes, select blocks, edit properties, compose layouts and use Ctrl+K for commands. `tests/browser.html?test` runs the spatial checks; `tests/authoring.html` runs live-interface regression checks.

The HTTP server is a development-only static file server for ES modules. There is no application backend, framework, package installation, remote asset fetch or persistent browser document storage. The source uses ordinary browser-compatible ES modules. The public entry point is `src/index.js`.

The isolated [Penbook checks workflow](../.github/workflows/penbook-01-checks.yml) runs the native Node tests and real headless Chrome checks. It does not modify the Testlab deploy pipeline.

## Documents

- [Prototype 01 brief](docs/PENBOOK_PROTOTYPE_01.md) — active scope and acceptance criteria
- [Vision](docs/PENBOOK_VISION.md) and [Architecture](docs/PENBOOK_ARCHITECTURE.md) — product and system context
- [Implementation plan](docs/PENBOOK_IMPLEMENTATION_PLAN.md) — stages within Prototype 01
- [Stage 01 engine](docs/PENBOOK_STAGE_01_ENGINE.md) — schema, transactions, resource model and initial evidence
- [Stage 06 evaluation and acceptance](docs/PENBOOK_STAGE_06_EVALUATION.md) — F01–F20 matrix, measured file and interaction benchmarks, limitations
- [Demo documents](demos/README.md) — five actual HTML files and three JSON equivalents
- [Stage 05 formats and file workflow](docs/PENBOOK_STAGE_05_FORMATS.md) — format contract, local permissions and verification
- [Stage 04 presets](docs/PENBOOK_STAGE_04_PRESETS.md) — configuration, templates and validation
- [Stage 03 authoring](docs/PENBOOK_STAGE_03_AUTHORING.md) — interaction, editor lifecycle and test coverage
- [Stage 02 spatial engine](docs/PENBOOK_STAGE_02_SPATIAL.md) — layout semantics, shared renderer, three content types, navigation, conversion, browser evidence and limitations

## Files

```
src/
  index.js                  public API
  application.js            explicit production module registration
  core/                     JSON invariants, registry, model, operations, transactions
  layouts/                  layout model, visual rules and conversion
  content/                  Markdown, raster image and safe SVG
  render/                   keyed shared renderer and static styles
  resources/                immutable bytes and object URL leases
  views/                    scroll, pan/zoom and paged navigation
  demo/                     reusable disposable fixtures
  ui/                       authoring session, selection, inspector and commands
  presets/                  schema, template creation and local app preset library
  formats/                  HTML/JSON adapters and embedded resource encoding
  files/                    local file/folder primitives and offline registration
tests/
  cases.js                  portable core regressions
  core.test.js              native Node core tests
  spatial.test.js           native Node spatial tests
  smoke-module.js           test-only registration
  fixtures/                 source-only JSON and four generated spatial fixtures
  browser.html / browser.js / browser-checks.js
  authoring.html / authoring-host.js / authoring-checks.js
```

Stage 06 delivered the five real files in `demos/` and the evaluation report. `tests/evaluate.mjs` drives the real-time Chromium demo round-trip and performance checks; see the report for methodology. Stage 07 is the final release/handoff.
