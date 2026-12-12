# Interpolatory cage

Source data: vertices, oriented polygon faces and per-edge sharp flags. No normal inputs. Surface normals are angle-weighted over smooth face fans; crease tangents use the intersection of adjacent tangent planes where possible. Open polylines use local three-point circumcircle tangents. Balanced biarcs are analytic but sampled for the ribbon solver, copied from Ribbon Surfaces. G0/G1 select intended cross-edge continuity, not curve shape. Surface normal and boundary residuals are reported before boundary mesh snapping. A graph-chart failure is reported per face; no substitute face is fabricated. The solver can internally select its existing position-only fallback, labelled in the inspector. No SMLib, NURBS or USD output is claimed in v0.1.0.

Examples: quarter-circle, spatial polyline, sphere, cylinder, sharp cube, concave planar face and freeform two-patch cage. Edit mode supports axis gumballs, numeric vertex positions, undo and crease toggling. Rendering is a lightweight canvas preview.

v0.2.0: independent G0/G1 vertices, G0/G1 face seams, smooth tangent along degree-two crease chains, direct viewport selection, mixed polyline and crease-loop benchmarks. G0 vertices impose chord tangents; both G0 endpoints imply straightness. Incompatible corner planes are diagnosed, not silently certified as G1. Studio shading interpolates vertex lighting.

v0.2.1: open surface boundaries now use the same shared three-point circumcircle tangent rule as degree-two crease chains at G1 vertices. Vertex normals are reconciled with the chain tangents. Boundary-chain tangent error is reported separately. All nine examples build; both end loops of the crease example are planar circles of radius 0.7 to floating-point precision.
