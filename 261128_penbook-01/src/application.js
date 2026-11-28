import { makeRegistry } from './layouts/model.js';
import { registerContent } from './content/modules.js';
import { layoutVisuals } from './layouts/render.js';
import { viewVisuals } from './views/navigation.js';

// Build an isolated, explicit set of implementations before the engine seals its registry.
function createRegistry() {
  return registerContent(makeRegistry({layouts:layoutVisuals,views:viewVisuals}));
}

export { createRegistry };
