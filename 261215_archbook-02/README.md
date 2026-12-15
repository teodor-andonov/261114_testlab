# Archbook Prototype 02

This prototype tests a file-first architectural workspace. Run `npm ci`, then
`npm run dev`. Open Commands with Ctrl+K and choose Open example project, or
start with an empty workspace and create a Model Object. Use the plus button
in its Compute stack to attach a compute or create one from a script. Select a
row to inspect it, and use the Explorer's row controls to change visibility or
activate a View or Canvas. Drag the workspace separators to resize its panels.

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
standalone Archbook browser file/session workflow. The fixed workspace follows
Modular Studio and Archbook. The Explorer adapts Direction 2's compact tree
rows, separate select/activate handlers and contextual actions. Three.js
OrbitControls provide viewport orbit, ray picking and framing.

The Replicad Studio and standalone Direction 2 paths exchange exact CAD across
multiple engines. This prototype starts with a single Rhino/OpenNURBS runtime,
using the local WASM loading pattern from Renderer Navigation. Project scripts
construct native polylines and capped extrusions. Three.js consumes line and
triangle buffers for display. Those buffers never replace the native geometry
in evaluated data.

## Compute stacks

A read participation receives the previous state's immutable data and passes it
through. A write participation can replace that state in the returned results.
Computes with several participants run once with all their preceding states.
Stack edges determine execution order and cycles are rejected before evaluation.
No result publishes partially across a compute's outputs.

Disabling a compute removes its contribution. A paused compute keeps its last
result and becomes stale when its authored inputs or predecessors change.
Manually recomputing updates that result while leaving pause enabled. A failed
compute keeps its last successful write results, if any. Downstream computes
that depend on stale states are blocked and show their own last good results.
Stage previews use the saved state at the selected participation.

The browser keeps successful snapshots, including native geometry, in memory.
It skips unchanged stages based on preceding state identity, configuration, and
source files actually used. Superseded evaluations are discarded. Rhino WASM
handles are retained across stages and released when no retained snapshot refers
to them. The facade example imports two synthetic Rhino NURBS curves and creates
a native ruled B-rep with a separate display approximation.

## Model Object data

A Model Object contains elements and a shared property schema. Property
definitions declare numbers, text, booleans, structured JSON, native geometry
lists, or object/element references. Values can be absent. Element IDs are
unique within their Model Object and assigned by project code. The runtime
checks schema and value types before a stage publishes. The table resolves
references against the evaluated project and identifies missing targets.

The viewport starts in Object mode. Choose Element mode for viewport element
picking, or select an element row to enter Element mode. Ctrl-click toggles
elements within one Model Object. Shift-click a table row to select a range
in the current sort and filter. Inspecting a compute or source file keeps the
current element selection. Choosing a different Model Object starts a new
selection. The table scrolls wide datasets, and property cells open the full
value or navigate to the referenced object or element. Selection and
visibility reuse viewport geometry and update existing table rows.

## Authored controls

Compute source can export `controls`, `actions`, and `feedback`. The
same inspector renders a compute's controls in its stack and in direct
selection. Evaluation consumes authored configuration; explicit actions
return a replacement configuration. An action may return
`{ kind: 'action-result', parameters, feedback }` to report its outcome.
Capture selection records object and element IDs. An action uses the current
inputs at its compute stage. The facade code decides whether an assignment
follows an ID or searches for the nearest stored host UV after a subdivision
change and reports unmatched rows. New overrides record their Model Object.
When migrating older override rows, fill their Target model before rebinding
the compute if they need to stay associated with the original model.
Disabling manual openings exposes the gradient again.

The panel compute builds capped native extrusions from planar triangles. On
warped cells, separate triangular bodies approximate the desired panel form.
Framing uses native rectangular extrusions. The Rhino file and the alternate
authored control-point compute populate the same Boundaries Object. The
independent Massing study uses the same controls and execution contract.

## Views and drawings

View Objects hold projection, camera, visible Model Object IDs, scale,
clipping, and optional property colors. Canvas Objects hold placements of
Views and nested Canvases along with line, rectangle, text, image and table
items. A compute binds each representation reference to the state it receives
at its position in that object's stack. Later changes to camera, styling or
layout keep existing bindings unless the compute reads a new state for that
reference. New references need declared computational bindings. The viewport,
sheet placements and SVG use the same resolver. These native-backed states
remain in memory. Stale drawings can be inspected while SVG export waits for
a current composition. A later failed stage cannot invalidate an earlier
drawing that already consumed a current state.

In the facade, **Analyse cell area** writes area in square metres and a status
to Cells without altering geometry. It sums two 3D triangles on the A–C
diagonal of each cell's four corners, an approximation for a curved surface.
Its minimum and maximum parameters drive the area colors. The cell area view
and schedule both read before classification. The sheet places them alongside
the technical and classification views. Free model display and Rhino export
use final model contents, with viewport stage previews available from the
stack. SVG export uses the final Canvas composition.

SVG exports contain vector paths from projected display edges and real SVG
text. Curves may be sampled and edges can overlap. There is no occlusion or
exact hidden-line solver. Optional raster image items remain embedded images.

## Save and export

Open facade example starts the bundled design study. Open example project
starts the smaller Massing study. Save source folder writes ordinary files in
`src/`, with the manifest written last. Download project packages those same
files for browsers that cannot open directories. The Files perspective lists
source files by folder. Edit downloaded or linked files in your usual editor,
then import replacement source files or reload the linked folder.

Reload project folder reads external changes. Where the browser exposes a
folder observer, the workspace can signal that the disk source changed.
Before saving into a linked folder it also compares the current source with
the last read or write and stops on a conflict. Save to another folder or
reload the external source before continuing. The project evaluates without
an `output/` folder. Export writes a new filename under `output/` for linked
projects or downloads the file for unlinked projects.

Rhino export writes native curves and B-reps, converting capped extrusions
to B-reps. User strings record object and element IDs, body index, and ordinary
properties. Model coordinates are interpreted as metres. Imported curves keep
their native coordinates, so the fixture and authored examples use metre units.

## Findings

The facade archive reopened in Rhino's reader with 783 objects, including 62
native curves, 720 closed B-reps, and one open host B-rep. The browser workflow
also reloaded an edited manifest, JavaScript helper and separate input file,
and reopened a portable source archive. Folder tests used Chromium file handles
with a test-selected directory. The native directory chooser is left to manual
acceptance.

Shared compute placement supported both an intermediate schedule and later
adaptive geometry. ID and UV assignment give different results when subdivision
changes. Test this distinction, stack discoverability, and the file handoff
with designers before migrating standalone Archbook. Higher-order CAD queries,
hidden-line projection and larger-model rendering remain open questions.

## Compute references and stack order

A registered Compute Object stores its ID, source path, authored parameters in
`config`, and execution settings. Several computes can use the same script.
Parameters are declared in the source's `controls` array, including controls in
groups. A parameter can have a typed `default` and `required: true`. Actions
and feedback have separate handlers and do not supply authored values.

Use `type: 'object'` with `objectType: 'Model'`, `'View'` or `'Canvas'`
and `intent: 'read'` or `'write'` for a compute reference. A value is an
object ID, or with `collection: 'list'` or `'map'`, an array or named
record of IDs. References without intent, element references and file paths
do not create execution dependencies. Use `null` to clear a scalar default.

Each target's `stack` is an ordered array of compute IDs. Bindings determine
participation and role. Multiple bindings to the same object produce one entry,
with write access if any binding requests it. Reconciliation preserves the
order of surviving entries, appends new ones, and rejects contradictory orders.
A required unset value leaves the compute incomplete. Each compute receives
the preceding state of every participant and may return contents for its write
targets.

### Update a v0.1.0 source project

Keep a copy of the old source. For each existing stack entry, add a compatible
object parameter to the compute's source or add an intent to an existing
parameter. Set that parameter's config value to the original target ID. If
the script uses `targets` or `input`, retain those arguments or use the named
config reference to resolve the target explicitly. Multiple registered computes
can use the same updated script with different bindings.

Keep the old stack entries and order for the first run. Archbook checks that
the declared bindings reproduce the old roles before converting the entries to
IDs. Save to persist the conversion. Existing parameters and assignments stay
in config. Arbitrary v0.1.0 scripts without declarations require these source
edits because their intended roles cannot be inferred from JS. The bundled
Massing and facade sources already use the new contract.

## Design review and checks

One source-declared reference mechanism handles scalar and collection
bindings, read and write roles, and shared compute scripts. Stack order is
visible per object, and edits that would make that order contradictory fail
before changing the project. Source files and ordinary parameters are the
authored state. The workspace can inspect two cards for the same compute
without creating another configuration. The facade and Massing exercises use
the same runtime and controls.

Run `npm test` and `npm run build`. The Playwright CLI scripts under
`tests/browser-*.cjs` exercise the actual app at a local Vite URL. Open a
fresh Chrome session for each script and run it with
`playwright-cli run-code --filename tests/browser-project.cjs`, or select
the assignment or representations script. The project script exercises
real browser file handles in an isolated browser directory and replaces
the operating system folder chooser for automation.

On one headless Chrome run with 160 facade cells, the median synchronous
handler time across 20 table selections fell from about 1,416 ms to 48 ms.
The same rows stayed in the DOM and WebGL uploaded no new geometry buffers
during the latter sequence. The test measured handler time on one machine.
Evaluation and drawing preparation still run on the main thread.

The prototype keeps Rhino3dm/OpenNURBS. The future standalone Archbook
direction is to prefer SMLib as its modelling kernel and Rhino3dm for
interoperability, retiring Replicad during a later migration.
