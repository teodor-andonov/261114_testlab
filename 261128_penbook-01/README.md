# Penbook — Prototype 01

A fresh, independent, browser-only composition foundation. This is experimental software; all current documents are disposable.

**Current checkpoint:** Stage 01, model engine. No runnable editor or gallery entry yet.

## Development

From this folder, with Node.js 22 or later:

```sh
npm test
npm run check
```

There are no npm dependencies to install. Node is used only for development tests; the production model modules are ordinary browser-compatible ES modules. The public entry point is `src/index.js`.

## Documents

- [Prototype 01 brief](docs/PENBOOK_PROTOTYPE_01.md) — active scope and acceptance criteria
- [Vision](docs/PENBOOK_VISION.md) and [Architecture](docs/PENBOOK_ARCHITECTURE.md) — product and system context
- [Implementation plan](docs/PENBOOK_IMPLEMENTATION_PLAN.md) — stages within Prototype 01
- [Stage 01 engine](docs/PENBOOK_STAGE_01_ENGINE.md) — current schema, contracts, decisions, evidence and limitations

## Files

```
src/
  index.js              public model API
  core/                 JSON invariants, registry, model, operations, transactions
  layouts/model.js      model-level layout and view definitions
  resources/store.js    immutable bytes and object URL leases
tests/
  smoke-module.js       registration-only test type and fixture generator
  cases.js              portable regression suite
  core.test.js          Node test runner
  fixtures/source-only.json
```

No application server, browser document database, earlier prototype code, or shared Testlab changes. Stage 02 adds actual rendering, user-facing modules and view behaviour. The test-only fixture is not a supported user-facing document type or one of the five final demos.
