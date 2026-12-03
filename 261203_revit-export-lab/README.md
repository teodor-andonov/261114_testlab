# Revit Export Lab

This is a clean-room research instrument, not an RVT exporter. It accepts local Rhino 3DM, inventories object IDs, layer paths, units, bounding boxes, object/geometry user text and exact openNURBS object archives. The original 3DM is authoritative (blocks and document resources are not flattened). It also compares CFB streams from two native Revit saves, including SHA-256 and common prefix/suffix, and saves raw stream specimens for analysis. No upload, Autodesk API, proprietary SDK or unlicensed code.

## Run
Node 22: npm install; npm test; npm run dev; npm run build. Runtime is browser-only. Dependencies: rhino3dm (MIT), cfb (Apache-2.0); Vite (MIT, build only).

## Evidence and blockers (2026-12-03)
- [rvt-rs ADR-002](https://github.com/DrunkOnJava/rvt-rs/blob/main/docs/decisions/ADR-002-semantic-write-api-gate.md): CFB stream copy/replacement, no supported geometry-authoring API.
- [RvtIO writer](https://github.com/IOExtend/RvtIO/blob/main/docs/writing.md): targeted existing parameter/record edits; geometry-dependent edits are refused.
- [Tekton](https://github.com/ckaragitz/tekton): documents experimental native creation and some Autodesk-validated files. No open-source licence found; do not use or redistribute its code/assets. Arbitrary B-rep authoring and production reliability not established.

No RVT is produced by this prototype. No renamed IFC, empty RVT or fake conversion.

## Controlled experiment (target one release, ideally Revit 2024)
1. Generate box-a.3dm: 1000 × 500 × 300 mm at origin, three user texts.
2. Obtain independently created same-release non-workshared RVT specimens: empty baseline; one Generic Model DirectShape box matching source; same element with one changed dimension; same element with one changed text parameter. Save each under a new name. Obtain a repeat save with no intentional changes as a control. A collaborator's Revit can make these research fixtures once; final converter must not require Revit.
3. Compare paired files, isolate changed streams and decompress/decode using the openly licensed rvt-rs/RvtIO infrastructure. Record input hashes and schema/class version. Distinguish element metadata, geometric representation, ID/index, references, and history changes.
4. Implement a version-specific encoder for a closed six-face planar B-rep and required records. First target a template-based writer; preserve unknown records and never modify source files. Reject unsupported objects.
5. Re-read the new output with independent readers; compare object count, dimensions (mm vs Revit internal feet), position and parameter values. Validate open/save/reopen in licensed Revit separately. Successful CFB parsing alone is insufficient.
6. Only after the box passes, test multi-object files, rotated solids, curved NURBS, trims, shared parameters and type/instance semantics. No contract delivery before validation.

This iteration is a preparatory tool; geometry encoding and RVT creation remain unsolved.
