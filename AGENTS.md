# Testlab agent guidance

## Purpose
Independent experiments published as static applications through GitHub Pages. Each prototype belongs in its own `YYMMDD_slug/` folder and is discovered from `prototype.json`.

## Runtime boundaries
- Browser-only client applications. Do not introduce application-owned servers, remote storage, authentication services or backend compute. An explicitly requested public third-party metadata API is allowed as an optional URL-enrichment feature; do not send the private bookmark database or notes.
- Build tools such as Vite, npm and GitHub Actions are allowed at development/deployment time; there must be no server process required at runtime.
- A prototype may use JavaScript, WebAssembly, browser Web Workers, Three.js and other browser-compatible libraries.
- Treat prototypes as independent. Do not impose shared frameworks or storage schemes on them.
- The gallery PWA is published at `/apps/`; ordinary prototypes are contained within it and must not own manifests. Explicitly designated standalone apps use `standalonePath` in prototype.json and publish to sibling paths with distinct stable manifest IDs and non-overlapping scopes. Namespace caches and storage by app; never delete unrelated caches. Shared origin and gallery theme are intentional.

## Data and files
- Prefer user-controlled files: open/import using file pickers and save/export to the user's file system.
- Do not add persistent browser databases or model-data storage without a requirement. In-memory state is fine; Cache Storage for offline app assets is fine.
- Keep exported formats honest. Do not mislabel tessellated geometry as exact CAD B-rep or NURBS geometry.

## Changes and commits
- Before work, check for uncommitted work and commit it first when present. GitHub-API-only changes start from a committed branch, so there is no local worktree to reconcile.
- Commit the completed changes after work. One commit is normally enough; use multiple logical commits for larger work or when connector operations require it.
- Keep existing experiments and gallery functionality intact.
- Work on a development branch and squash-merge completed updates into `main` automatically, without asking the user for separate merge or publish approval. Delete merged development branches when the available tools permit it.
- Run fast automated checks (syntax, unit tests and production build) when available. Fix known failures before merging; do not wait for pending browser smoke tests or require manual browser verification as a release gate. Keep existing automated browser coverage and report its status.
- Publishing is part of completing an update: merging into `main` triggers GitHub Pages. Check the deployment for the exact merge SHA, diagnose and retry failures, and confirm the public `release.json` matches that deployment SHA and each affected prototype HTML matches its recorded source/build SHA and expected version before reporting publication as successful. Do not treat a merge or artifact upload as publication. If verification cannot finish in the current session, explicitly report the blocker and workflow link; never claim a pending deployment is live.
- The user performs manual browser and visual acceptance testing against the published prototype. Use their feedback for the next update; do not leave completed work in an open PR merely awaiting manual testing.

## Incremental CI/CD
- Discover dated prototype folders with an index.html automatically. npm prototypes may declare test, test:cad and build scripts; a production build must emit build/index.html. Use package-lock.json when available. Keep other browser/regression checks path-filtered by prototype.
- The deployment fingerprints each committed prototype tree plus relevant build/test infrastructure and toolchain; only changed or uncached apps run installs, tests and builds. Store raw compiled outputs and successful test receipts in the Actions cache, not Git. Missing/expired caches rebuild safely. Never skip required builds or publish uncompiled source in their place.
- Validate publication routes, legacy redirects, distinct manifest identities and disjoint PWA scopes; only the gallery and explicitly designated standalone apps may own manifests. Root legacy manifest is an alias of the same gallery identity, retained for existing installs.
- Always assemble a fresh complete Pages artifact from current static sources and prepared compiled builds. Gallery-only changes can reuse app builds. Update the shared-input fingerprint list in prepare_prototypes.py if a new shared build dependency is introduced. Use the workflow_dispatch force_full_rebuild option to bypass all cache reuse.
- Keep CI checks scoped to affected folders; shared gallery integrity checks can run independently. Preserve existing browser coverage. Review the workflow summary for prepared/reused prototypes.

## Prototype versions and release reporting
- Give each independently deployed prototype its own plain SemVer `MAJOR.MINOR.PATCH`, e.g. `0.2.0` (no alpha, beta, dev or other prerelease suffixes). This is **an app version**, not the gallery's version. Bump it for user-facing releases. Store the version in the prototype's `package.json` (or `prototype.json` when not using npm).
- **Every published prototype must display its app version and short source/build commit SHA in the bottom-right corner**, e.g. `v0.2.0 · 35edd43`. For compiled apps use the actual build receipt commit; for source-only apps use the last commit touching the folder. Never relabel cached compiled assets as built at a newer commit. `release.json` records the overall deployed Git HEAD separately from each app's `projectCommits` entry. Gallery links use the deployment SHA for cache busting. Shared infrastructure-only changes may retain app versions and app SHAs.
- Each prototype receives the shared bottom-right navigation dot (click to reveal Home, theme and GitHub buttons) at publication via `prototype-shell.js`/`.css`. Do not add duplicate Back/Home buttons, theme switches or floating update UI to the prototypes. PWA updates should activate naturally after old windows close, not force a reload of active work. Provide a local `testlab-theme.css` file with light/dark palette overrides so your prototype visibly supports both themes. The shared selection uses `testlab-theme` in localStorage and a `testlab:themechange` event.
- Avoid changing prototype storage or compute behaviour just to support the shared UI.
- **Default to one searchable command palette for operational actions**, rather than adding standalone toolbar buttons on each request. Only add visible action buttons when the user explicitly asks or a core form/accessibility function needs one. Prefer native inputs and compact layouts.
- At the end of every update, report the affected app version(s), short source/build commit SHA (matching the bottom-right label), overall deployment SHA when different, and direct published URLs with a `?v=<deployment SHA>` cache-busting query. Include the deployment workflow link and explicit verification result. If not live, distinguish intended release SHA from the currently verified published SHA.
- Prefer one release commit for related changes, or logical increments if connector operations require multiple commits. Treat the gallery's version and Git-history fields as publication metadata, not proof of a live deployment.

## Gallery ordering and migration
- Use the prototype's original start date in `YYMMDD_slug/`, not the migration date. For migrated repositories record `createdAt` (ISO-8601) in `prototype.json`; use the source repository creation timestamp when earlier history is unavailable.
- Keep newest-first ordering by creation date. Locally pinned apps appear first, also newest-first; pins are gallery preferences stored in `testlab-pinned-prototypes` in localStorage.
- For migrated ordinary prototypes remove their individual manifest and installation UI; keep folder-scoped workers and app-specific caches where needed. Do not archive source repositories until the migrated app has been published and verified in a browser, including offline behavior where applicable.

## Gallery appearance
- Give every prototype an appropriate Lucide icon via the `icon` field of `prototype.json`. Store official SVGs locally in `icons/lucide/` (include the upstream license); never substitute initials or load icons from a CDN at runtime.
- Use grayscale for gallery and shared navigation chrome. Keep a single always-visible minimal dot at bottom right across gallery and prototypes, with a click-to-expand vertical menu; no duplicate top-level theme/GitHub buttons. The dot occupies the same hit area as a circular menu button, with a centred visible circle at half its diameter. Keep the release label clear below it. Retain the compact Testlab header and footer.
- Gallery views: large cards, small cards, icons, list and table. Persist the view preference locally and preserve the same pinning, search and date ordering in all views. Icons view uses tiny tiles with a Lucide icon, initials and accessible full app names. Icon tiles fill the available row width with equal flexible columns and remain square. Hide unpinned pin controls by default on all devices; reveal on mouse hover, keyboard focus or a touch long-press (which must not open the app). Pinned controls remain visible.

- The Standalone section includes monorepo standalone apps and discovers public Pages-enabled repositories owned by `teodor-andonov` through the unauthenticated GitHub REST API, excludes Testlab, and caches only public listing metadata locally. Reuse the gallery views and pinning with independent search/view preferences. External standalone deployments, versions and PWA identities remain owned by their respective repositories; do not deploy or health-check them from Testlab.

- In every gallery view, provide a separate GitHub source link to the prototype folder on `main` or the standalone repository. Keep app links unchanged; source links use the local GitHub icon and reveal on hover, keyboard focus or touch long-press, like unpinned pins.
