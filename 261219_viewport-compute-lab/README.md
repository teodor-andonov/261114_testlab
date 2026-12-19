# Viewport Compute Lab

Code-first computational modeling in a browser. Use **Commands** or **K** to create operations, click an object to follow or replace its input, and use **Source** to inspect the same code. Select a line and activate one of its handles. For the plane intersection, follow one of its input planes instead. **Undo** and **Redo** share the same history for both editing surfaces.

The model is one portable text file. Download and Open are in Commands. The app interprets a small allowlist: single `const` assignments, built-in calls, named references, numeric and string literals, and comments. It does not execute arbitrary TypeScript. The geometry is a synthetic browser preview, not a CAD export. An invalid source keeps the last valid view and blocks viewport editing.

Run `npm ci`, `npm test`, `npm run dev` or `npm run build`.
