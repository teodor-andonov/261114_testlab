# Renderer & Navigation Lab

A static vanilla JavaScript Testlab prototype. It sends the same indexed triangle meshes, colours, stable object IDs and camera pose to **Three.js / WebGL** and **IFClite / WebGPU**. No IFC file or backend is required. The IFClite path uses the published `@ifc-lite/renderer/core` package, not an iframe or a Three.js simulation. If its adapter fails the app falls back to Three.js and says so.

## What to try

1. In **Pavilion**, switch renderers without moving the camera. Select a column or panel. Change projection and confirm the same element remains selected.
2. Switch between **Stock** and **CAD** OrbitControls. Compare scrolling near the edge of the model; CAD zooms toward the cursor. Double-click a surface in CAD to make that point the orbit pivot. Right-drag pans and touch supports pinch.
3. **Walk** around the pavilion with WASD or arrows and drag to look; it uses fixed eye height and simple wall/column collisions. **Fly** disables collisions and adds Q/E height controls. Touch buttons are also available. This is not a general navmesh, gravity, stairs, or a port of IFClite's first-person controller.
4. Load **Panel array** for 2,000 independent panel meshes and compare frame timings from the same pose. The Three.js reference deliberately uses one mesh per part; the IFClite backend applies its own batching. These are renderer configurations, not a WebGL-vs-WebGPU API benchmark. CPU time wraps each render call; draw counts are backend-reported; FPS is animation-frame cadence, not a GPU timer.
5. Load **Rhino mapping demo**, or press **K → Open local Rhino .3dm**. The reader runs locally. Imported visible triangles feed both renderers; Rhino layers and IFC-tagged properties populate the project list and inspector. Rhino CAD is not retessellated here: B-reps without supported render meshes, curves and point clouds are omitted. Walk collisions are available only for the pavilion. No live imports from Replicad or SMLib yet; their tessellated output would use the same neutral mesh shape.

The navigation layer is shared so that backend switching isolates rendering. It uses Three.js OrbitControls with CAD-oriented interaction options and a small independent walk/fly controller, inspired by the [IFClite camera modules](https://github.com/LTplus-AG/ifc-lite/tree/main/packages/renderer/src), not copied from them. The package remains under its upstream MPL-2.0 license. The included Rhino file is the synthetic Testlab mapping fixture.

```sh
npm ci
npm test
npm run dev
npm run build
```

Vite emits `build/` with relative URLs and a folder-scoped worker to cache the built prototype and bundled demo. There is no separate PWA install identity. For live GPU testing use a current browser with WebGPU enabled and a usable adapter.
