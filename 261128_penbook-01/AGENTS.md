# Penbook Prototype 01 — scoped guidance

Read the Testlab root AGENTS.md first. Then read [Penbook agent guidance](docs/AGENTS.md), [Vision](docs/PENBOOK_VISION.md), [Architecture](docs/PENBOOK_ARCHITECTURE.md), [Prototype 01](docs/PENBOOK_PROTOTYPE_01.md) and [Implementation plan](docs/PENBOOK_IMPLEMENTATION_PLAN.md). Prototype 01 is the scope authority. Work independently from prior prototypes and other repositories; do not consult previous chats. Keep implementation in this folder. The supplied docs in docs/ are the founding reference; record actual implementation decisions, test evidence and deviations separately. Do not add a discoverable prototype manifest until a working entry point exists.

Current implementation: [Stage 01 engine, schema and evidence](docs/PENBOOK_STAGE_01_ENGINE.md). Read it before extending the core; the schema and API are experimental, not a compatibility commitment.

Stage 02: [Spatial engine, renderer, module/view contracts and verification](docs/PENBOOK_STAGE_02_SPATIAL.md). Preserve the existing keyed renderer and model/presentation separation in Stage 03. Use the dedicated Penbook Node and Chromium regression harness; do not substitute per-demo renderers.

Stage 03: [Authoring shell, editor contract and limitations](docs/PENBOOK_STAGE_03_AUTHORING.md). Preserve generic selection/command/inspector and module-owned native editors; use the shared transaction history and renderer. Run the live authoring browser harness as well as prior checks.

Stage 04: [Preset configuration, template contract and verification](docs/PENBOOK_STAGE_04_PRESETS.md). Preserve the distinction between active settings, app preset library and saved document snapshot. Stage 05 must serialize the document preset and its resource dependencies with the authoritative composition; no document binaries or automatic document saves in localStorage.
