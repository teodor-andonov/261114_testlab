# Architecture

## WHY
Test UI interaction and component architecture separately from CAD modelling and persistence.

## WHAT
A compact project workspace with selection, view navigation and contextual property editing over an architectural facade fixture. Views reference project data; UI state is transient. Parameters are editable without implying regeneration.

## HOW
Typed domain records and pure operations in domain.ts. React owns the project and transient selection/workspace state; panels receive derived data and callbacks. Three.js owns the renderer, camera, orbit controls and instanced geometry lifecycle, driven by records and selected IDs. It does not own the canonical project. shadcn registry components supply styled composition; Base UI supplies behaviour. Local CSS sets the visual tokens; Tailwind supports registry classes. No global store, no backend, no production CAD engine.
