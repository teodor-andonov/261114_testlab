async page => {
  await page.setViewportSize({ width: 1320, height: 900 });
  const explorer = page.getByRole('region', { name: 'Explorer' });
  const inspector = page.getByRole('region', { name: 'Inspector' });
  const button = (root, name) => root.getByRole('button', { name, exact: true });
  const row = name => button(explorer, name);
  const status = page.locator('#status');
  const modelNames = ['Primary', 'Secondary'];
  page.on('dialog', async dialog => {
    if (dialog.type() === 'prompt' && dialog.message() === 'Model name') {
      await dialog.accept(modelNames.shift()).catch(() => {});
    } else if (dialog.type() === 'confirm' && /Run the updated project source/.test(dialog.message())) {
      await dialog.accept().catch(() => {});
    } else {
      await dialog.dismiss().catch(() => {});
    }
  });

  async function command(name) {
    await button(page, 'Commands Ctrl K').click();
    await button(page, name).click();
  }
  async function createFrom(model, name, mode, script) {
    await explorer.getByRole('combobox', { name: 'Explorer perspective' }).selectOption('Project');
    await row(model).click();
    await button(inspector, 'Add compute to ' + model).click();
    const dialog = page.getByRole('dialog', { name: 'Add compute' });
    await dialog.getByLabel('Use').selectOption(mode);
    const source = dialog.getByLabel('Script source');
    if (mode === 'new') await source.fill(script);
    else await source.selectOption(script);
    await dialog.getByLabel('Name', { exact: true }).fill(name);
    await button(dialog, 'Add compute').click();
    await dialog.waitFor({ state: 'hidden' });
    const card = inspector.locator('details', { has: page.locator('summary').getByText(name, { exact: true }) });
    if (mode === 'new' && !(await card.getByLabel('Target model', { exact: true }).inputValue())) {
      throw Error('New script did not auto-bind to the selected model');
    }
    if (mode === 'source' && !(await card.getByLabel('Target', { exact: true }).inputValue())) {
      throw Error('Existing script did not auto-bind to the selected model');
    }
  }

  const script = `export const controls = [
    { key: 'target', type: 'object', label: 'Target', objectType: 'Model', intent: 'write', required: true },
    { key: 'peer', type: 'object', label: 'Peer', objectType: 'Model', intent: 'read' },
    { key: 'reads', type: 'object', label: 'Extra reads', objectType: 'Model', intent: 'read', collection: 'list' }
  ];
  export function run({ config, cad }) {
    return { [config.target]: { schema: { shape: 'geometry', width: 'number' },
      elements: [{ id: 'cube', values: { shape: [cad.box([0,0,0], [3,2,1])], width: 3 } }] } };
  }`;

  await command('Create Model Object');
  await row('Primary').waitFor();
  await createFrom('Primary', 'Template mass', 'new', 'src/compute.js');
  await command('Create Model Object');
  await row('Secondary').waitFor();
  await page.locator('#source-files').setInputFiles({ name: 'shared.js', mimeType: 'text/javascript', buffer: Buffer.from(script) });
  await explorer.getByRole('button', { name: 'shared.js', exact: true }).waitFor();
  await createFrom('Primary', 'First use', 'source', 'src/shared.js');
  await createFrom('Secondary', 'Second use', 'source', 'src/shared.js');

  await row('Second use').click();
  await inspector.getByLabel('Peer', { exact: true }).selectOption({ label: 'Primary · Model' });
  await row('Primary').click();
  const secondInPrimary = inspector.locator('details', { has: page.locator('summary').getByText('Second use', { exact: true }) });
  await secondInPrimary.waitFor();
  await row('First use').click();
  await inspector.getByLabel('Peer', { exact: true }).selectOption({ label: 'Secondary · Model' });
  await status.getByText(/Contradictory compute stack order/).waitFor();
  if (await inspector.getByLabel('Peer', { exact: true }).inputValue()) throw Error('Rejected relationship was stored');
  await row('Second use').click();
  await inspector.getByLabel('Peer', { exact: true }).selectOption('');
  await row('Primary').click();
  await secondInPrimary.waitFor({ state: 'detached' });
  await row('First use').click();
  await inspector.getByLabel('Peer', { exact: true }).selectOption({ label: 'Secondary · Model' });
  await inspector.getByLabel('Add reference', { exact: true }).selectOption({ label: 'Primary · Model' });
  await row('Primary').click();
  if (await inspector.locator('summary').getByText('First use', { exact: true }).count() !== 1) throw Error('Duplicate participation');

  // Use real FileSystem handles inside the test browser. Only the OS folder picker is replaced.
  await page.evaluate(async () => {
    const origin = await navigator.storage.getDirectory();
    const directory = await origin.getDirectoryHandle(crypto.randomUUID(), { create: true });
    window.showDirectoryPicker = async () => directory;
  });
  await command('Save source folder');
  await status.getByText(/Source saved/).waitFor();
  await page.evaluate(async replacement => {
    const root = await window.showDirectoryPicker();
    const src = await root.getDirectoryHandle('src');
    const file = await src.getFileHandle('shared.js');
    const writer = await file.createWritable();
    await writer.write(replacement);
    await writer.close();
  }, script.replace('[3,2,1]', '[7,2,1]').replace('width: 3 }', 'width: 7 }'));
  await command('Save source folder');
  await status.getByText(/Folder source changed on disk/).waitFor();
  await command('Reload project folder');
  await status.getByText('Evaluated', { exact: true }).waitFor();
  await row('Primary').click();
  await page.getByRole('region', { name: 'Element table' }).getByRole('row')
    .filter({ has: button(page, 'cube') }).getByRole('button', { name: '7', exact: true }).waitFor();
  await command('Export Rhino 3DM');
  await status.getByText(/Saved output/).waitFor();
  const result = await page.evaluate(async () => {
    const root = await window.showDirectoryPicker();
    const src = await root.getDirectoryHandle('src');
    const manifest = JSON.parse(await (await (await src.getFileHandle('project.json')).getFile()).text());
    const output = await root.getDirectoryHandle('output');
    const file = await (await output.getFileHandle('Untitled project.3dm')).getFile();
    return { objects: manifest.objects.length, bytes: file.size, header: await file.slice(0, 24).text() };
  });
  if (result.objects !== 5 || !result.header.startsWith('3D Geometry File Format')) throw Error('Invalid project or Rhino output');
  return result;
}
