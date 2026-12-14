# UI Architecture Lab

Two independent experiments in one Testlab prototype.

- `01-test/`: preserved controlled comparison; nine variants, shared reference and measurements. Each variant has its own source directory. `source-map.json` maps the preserved files into a disposable legacy build/test workspace so Test 01's original imports, behavior and measurements remain unchanged.
- `02-test/`: native-workflow Archbook-style interface experiment, five stacks; shared domain data/geometry infrastructure only. See its README.

Run `npm install`, `npm test`, `npm run build`, and serve `build/` over static HTTP. All Test 01 stack implementations and reference data are preserved by blob identity. The only changed Test 01 file is its host module, to repair the previously failing Source inspector (render after mounting). No runtime server or CDN required.
