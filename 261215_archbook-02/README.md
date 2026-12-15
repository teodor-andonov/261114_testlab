# Archbook Prototype 02

This prototype tests a file-first architectural workspace. Run `npm ci`, then
`npm run dev`. Open Commands with Ctrl+K and choose Open example project, or
start with an empty workspace and create a Model Object and a Compute Object.
Add the compute to the model's stack, then edit its authored configuration.

## Source and evaluated project

`src/project.json` registers each Object by its immutable ID and type. A Compute
Object points to an ordinary ES module. Multiple Compute Objects can share that
file and carry independent configurations. Other JS files are helpers. Source
modules can use relative imports. Folder access requires browser support for
the File System Access API. The portable `.archbook` file stores the same source
files and can be downloaded and opened with ordinary browser file controls.
Evaluated contents stay in memory. Only run JavaScript from project sources
you trust.

## Implementation

The file workflow adapts Archbook 01's directory-handle approach and the
standalone Archbook browser file/session workflow. The fixed docks follow
Modular Studio and the Archbook workspace. Viewport orbit, ray picking and
framing use Three.js OrbitControls, as in Archbook 01. USD Studio's separation
of preview and model state also applies here.

The Replicad Studio and standalone Direction 2 paths exchange exact CAD across
multiple engines. This prototype starts with a single Rhino/OpenNURBS runtime,
using the local WASM loading pattern from Renderer Navigation. Project scripts
construct native polylines and capped extrusions. Three.js consumes line and
triangle buffers for display. Those buffers never replace the native geometry
in evaluated data.
