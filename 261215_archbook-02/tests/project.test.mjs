import assert from 'node:assert/strict';
import test from 'node:test';
import factory from 'rhino3dm';
import { createCad, nativeGeometry } from '../src/cad-core.js';
import { evaluate } from '../src/evaluate.js';
import { addObject, blankProject, parseProject, removeObject } from '../src/project.js';
import { packProject, unpackProject } from '../src/files.js';

test('blank project, registered shared source, exact bodies and source round-trip', async () => {
  const project = blankProject();
  const mass = addObject(project, 'Model', 'Mass');
  const compute = addObject(project, 'Compute', 'Build mass', 'src/build.js');
  const inactive = addObject(project, 'Compute', 'Another use', 'src/build.js');
  inactive.config = { width: 10 };
  mass.stack.push({ computeId: compute.id, role: 'write' });
  compute.config = { width: 6 };
  const files = new Map([['src/build.js', 'ordinary JS'], ['src/helper.js', 'module helper']]);
  const reopened = unpackProject(packProject(project, files));
  assert.deepEqual(parseProject(reopened), project);
  assert.equal(reopened.get('src/helper.js'), files.get('src/helper.js'));
  const rhino = await factory();
  const cad = createCad(rhino);
  const loaded = [];
  const loader = async source => {
    loaded.push(source);
    return { run: ({ config, cad }) => ({
      [mass.id]: { schema: { shape: 'geometry' }, elements: [{
        id: 'piece', values: { shape: [cad.box([0, 0, 0], [config.width, 3, 2]), cad.curve([[0,0,0],[0,0,2]])] },
      }] },
    }) };
  };
  try {
    const result = await evaluate(project, loader, cad.api, reopened);
    const [solid, curve] = result.get(mass.id).elements[0].values.shape;
    assert.ok(nativeGeometry(solid) instanceof rhino.Extrusion);
    assert.ok(nativeGeometry(solid).isSolid);
    assert.ok(nativeGeometry(curve) instanceof rhino.Curve);
    assert.deepEqual(loaded, ['src/build.js']);
    compute.enabled = false;
    assert.deepEqual((await evaluate(project, loader, cad.api, reopened)).get(mass.id).elements, []);
    removeObject(project, compute.id);
    assert.deepEqual(mass.stack, []);
    assert.equal(project.objects[0].id, mass.id);
  } finally { cad.prune([]); }
});
