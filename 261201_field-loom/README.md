# Field Loom

A browser-only sketchbook for orthogonal direction fields. Move radial/vortex sources, vary influence, spacing and twist, and generate two families of streamlines. The seeded integration is deterministic for a given project; source influence is blended in double-angle space to avoid director sign flips. Midpoint integration and a spatial exclusion grid distribute traces. These are visual line fields, not structural stress analysis or an exact CAD representation.

- Choose a preset, drag handles or double-click the drawing to add a source. Ctrl/Cmd+K opens the command palette.
- Save/open a versioned JSON project, export clean SVG paths or DXF lightweight polylines (unitless coordinates, Y-up). DXF is sampled linework, not NURBS.
- No dependencies, server, manifest or persistent model storage. Testlab supplies the shared shell and release label. Open index.html directly for local use.

Automated geometry checks during initial authoring: deterministic outputs, finite points inside the domain, both families populated at four spacings, cross-field disable. Manual browser and CAD-import checks remain outstanding.
