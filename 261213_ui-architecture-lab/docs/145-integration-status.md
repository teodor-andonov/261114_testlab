# Task #145 — integration status (partial)

- Basecoat: official npm package `basecoat-css@1.4.5`, MIT. Precompiled CSS and local JS component modules available. Actual D adapter and verification still outstanding.
- shadcn-html: pinned unmodified source files, MIT, no package dependency or build step. Seven initial examples are available directly under `assets/shadcn-html.html?example=button` (button, inputs, select, tabs, accordion, dialog, tooltip). Native and upstream JS behaviours are distinguished in code. Reference overrides are separate. This integration spike is deliberately not exposed as a completed selectable stack in the main comparison catalog. Context menu, searchable select, command palette, resizable panels, hierarchy, multi-selection, reorder and IDE integration are outstanding, as is full visual parity.
- Franken UI: official upstream repository https://github.com/franken-ui/ui (MIT); pin published release and confirm actual browser bundle, UIkit/Lit dependencies and APIs before integration. F adapter and verification outstanding.

No alternative is simulated with a renamed native stack. Task #145 remains open until all three real implementations and full matching fixtures pass.
