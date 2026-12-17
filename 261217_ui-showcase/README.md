# UI Showcase

Two independent implementations in a single Testlab prototype. The top-level comparison shell is vanilla HTML and retains each demo in a separate iframe so the React/Tailwind CSS and vanilla styling do not interfere. Each has its own five tabs (landing, project, journal/blog, CAD, dashboard). The vanilla source is unchanged at public/vanilla.html and can be opened independently. The shadcn demo uses the official Base UI Nova registry components and dashboard-01 block.

npm install
npm run dev
npm run build

The build installs missing registry components, explicitly exposes their actual source to Tailwind, verifies essential compiled component utilities, and produces build/index.html, build/shadcn.html and build/vanilla.html. No screenshot work runs on deployment.

For screenshots: GitHub Actions → UI Showcase visual review → Run workflow. The standalone workflow builds the comparison, runs Playwright across both demos and four viewport/theme combinations, and uploads visual-review for 30 days, including report.json. Local equivalent: npx playwright install chromium; npm run build; npm run review. Generated screenshots live in review/, not the deployment build or Git.

Both former prototype folders are consolidated here; their history remains in Git. The shared Testlab theme is synchronised into both frames. CAD outputs remain schematic parameter JSON.
