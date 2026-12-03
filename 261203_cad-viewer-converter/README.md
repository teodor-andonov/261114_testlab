# CAD Viewer & Converter

Browser-only USD / Maya / Rhino / IFC4.3 viewer and converter. One workspace, no uploads.

| Source | View | Export |
| --- | --- | --- |
| USD / USDA / USDC / USDZ | Existing USD mesh / SMLib B-rep previews | — |
| Maya MA / experimental MB | Static polygon geometry | 3DM with layers, materials and groups |
| Rhino 3DM | Meshes, B-reps with cached meshes or supported planar boundaries, curves and points | IFC4X3_ADD2 native or mesh; exact object archives JSON |
| IFC4X3_ADD2 | web-ifc tessellated preview, spatial tree, attributes, property sets, type, material and representation inspection | — |

Native IFC export uses IfcPolygonalFaceSet for Rhino triangle/quad mesh faces (non-planar quads split), IfcFacetedBrep for closed straight-edged planar B-reps and IfcShellBasedSurfaceModel for supported open planar faces. Source geometry remains exact for planar B-reps (no diagonal edges). For other B-reps and surfaces, Rhino 9.2 beta exposes the original vertices, edges and oriented face loops; native export encodes exact clamped polynomial/rational NURBS curves and surfaces, including regular inner loops, as IfcAdvancedFace in IfcAdvancedBrep or shell surface models. Periodic splines, singular trims, invalid/non-manifold topology and unresolved solid cavity classification are explicitly rejected. This is an initial exact export implementation, not universal Rhino geometry coverage. Solid orientation is determined using a temporary sampled trimmed-surface volume only when openNURBS reports unknown orientation; this does not change the exported exact geometry. IfcOpenShell checks generated planar and curved bodies independently. The separate triangulated mode uses available render meshes. No silent dropping or downgrade. Native mode does not imply a certified MVD or native Revit families. Rhino GUIDs, model units, layer names, material user text and object/geometry user text survive export. The Revit binary comparison experiment was removed; source object archive export remains. IFC files must declare IFC4X3_ADD2. IFC display uses triangles even when the source representation is exact. Source geometry is not altered by viewing.

Run npm install, npm test, npm run build and npm run test:browser (Playwright Chromium). CI also checks IFC fixtures with IfcOpenShell.
