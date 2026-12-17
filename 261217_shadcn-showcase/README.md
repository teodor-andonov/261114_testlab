# shadcn Showcase

Five independent layout examples inside one React app. The UI uses the official shadcn Base UI / Nova registry components, Tailwind 4, Geist, and the Neutral theme. Only chart palette and dark sidebar accent are explicitly neutralized to avoid brand colors. Components are installed from the official registry on the first build or dev run, rather than hand-copied approximations. The registry needs network access at build time only.

```sh
npm install
npm run dev
npm run build
```

The build emits build/index.html and relative asset URLs for Testlab. Generated registry components and npm lockfile should be committed in a follow-up once the first dependency install is verified; this initial connector-based implementation cannot perform a networked npm install locally. All data is illustrative and in-memory. The CAD view is an interactive schematic, not a CAD kernel.

Theme: the Testlab shell controls light/dark via data-theme and testlab:themechange. The app adapts to shadcn's native .dark class. No app-specific design-system layer.
