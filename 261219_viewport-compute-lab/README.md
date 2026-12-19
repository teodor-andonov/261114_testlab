# Viewport Compute Lab

A standalone Testlab experiment in editing computational geometry from either the viewport or the model source. Nothing is sent to a server.

## Try the two studies

- **Geometry study:** select `span`, use **Pick** on its End, and replace B with another point in 3D. The other line attached to B stays put. Select B and drag its Move point handle; only geometry still referencing B follows. Compare the vector line's origin, direction and length handles. For the intersection, follow either of its plane inputs: it has no reshape handle.
- **Façade study:** use the demo selector, then select `panels` and choose **New depth field…**. For a distance field, pick a point in the viewport and drag it or swap its reference. Choose a local U gradient to drive depth across the surface instead. Click one panel for its evaluated depth and cell coordinates; follow Grid to change columns or rows.

**Source** shows the same model file. **Commands** (or K) includes Open, Download, and the modeling operations. A viewport edit replaces source arguments or inserts a declaration. **Undo** / **Redo** work across both views. Switching demo is undoable; download your file to keep it. A syntax or evaluation error keeps the last valid preview visible and blocks stale edits. There are no hidden per-panel overrides.

## Model language and limits

The interpreter accepts single `const` declarations, numeric and string literals, references to named values, and calls to the app's built-in operations. A reference may point to a declaration later in the file; the evaluator resolves dependencies and rejects cycles. Arbitrary code, imports, loops and custom functions do not run. The finite plane demo covers orthogonal axis-aligned planes, and the façade is a synthetic curved surface. Neither is a CAD-kernel export. The 3D view needs WebGL.

The source/parser and operation registry do not depend on the renderer. The operation definition supplies input types, evaluation and handle semantics. The viewport turns those handles into source changes and maps a panel hit to the current grid, not to a persistent panel ID. The full TypeScript parser is the largest download in this prototype.

## Run and check

```sh
npm ci
npm test
npm run build
npm run dev -- --host 127.0.0.1 --port 4357
# In another terminal, after installing Playwright Chromium if needed:
node test/browser.mjs
```

The browser test uses installed Edge on Windows if available, or Playwright Chromium. Use `CHROMIUM_PATH` to supply another compatible browser executable, and pass a URL to test a production build.
