# CAD Viewer & Converter

A single browser-only workspace with resizable Explorer and Inspector, multi-file scene, command palette, visibility, grid, materials and display modes. Consolidates USD Viewer, Maya to 3DM and Revit Export Lab. No upload or backend.

| Source | View | Export |
| --- | --- | --- |
| USD / USDA / USDC / USDZ | Existing USD meshes; SMLib extension B-reps for supported USDA; quality modes | — |
| Maya MA / experimental MB | Existing static polygon decoder, subdivision, layer and material preview | 3DM meshes with materials, UVs, layers and optional groups |
| Rhino 3DM | Meshes, supported B-rep faces, curves and points; object user text | IFC 4.3 ADD2 tessellated bodies; JSON exact object archives |
| RVT / RFA | Raw CFB comparison in research dialog, not geometry viewer | Diff JSON and raw streams |

Select a file in Explorer. Maya settings appear in Inspector (source axis, subdivision, layer organization, visibility and groups); exports are available in Ctrl+K and Inspector. Rhino IFC exports one element per object with source GUID, Rhino layer and user-text property sets. The optional `ifcClass` user text selects a supported element class; otherwise generic proxy. The `material` user text becomes IfcMaterial. Coordinates are in metres, Z-up. Tessellated representations are not exact NURBS; original object archives can be exported separately. No family creation or native RVT export. IFC4.3 is the latest published schema; Revit compatibility must be checked in the target release. If an object is unsupported or lacks complete mesh data, the exporter rejects the whole file instead of silently dropping objects. Save render meshes in Rhino for complex B-reps. Mesh-free B-reps with a single straight-edge planar boundary per face are triangulated directly; a generated box is covered by regression tests; blocks, complex trims without cached meshes, and curve-only geometry are unsupported by IFC export. No guarantee of full MVD certification.

Maya parser and Rhino mesh writer regression tests are retained, as are USD BRep and browser tests. Previous Maya-only layout tests were superseded by the unified UI. Run npm install, npm test, npm run build, npm run test:browser (Playwright chromium required). IFC CI uses IfcOpenShell for independent parsing and property checks.
