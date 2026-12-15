import { manifestPath, sourcePath } from './project.js';

export function withManifest(project, files) {
  return new Map(files).set(manifestPath, JSON.stringify(project, null, 2) + '\n');
}

export function packProject(project, files) {
  return JSON.stringify({ format: 'archbook-project-1', files: [...withManifest(project, files)].map(([path, value]) =>
    [path, typeof value === 'string' ? value : { base64: value.toBase64() }]) }, null, 2);
}

export function unpackProject(text) {
  const archive = JSON.parse(text);
  if (archive.format !== 'archbook-project-1' || !Array.isArray(archive.files)) {
    throw new Error('Select an Archbook project file.');
  }
  const files = new Map();
  for (const [path, value] of archive.files) {
    sourcePath(path);
    if (files.has(path)) throw new Error('Duplicate source: ' + path);
    files.set(path, typeof value === 'string' ? value : Uint8Array.fromBase64(value.base64));
  }
  return files;
}

export async function readFolder(root) {
  const files = new Map();
  async function walk(directory, prefix) {
    for await (const [name, handle] of directory.entries()) {
      if (name.startsWith('.')) continue;
      const path = sourcePath(prefix + name);
      if (handle.kind === 'directory') await walk(handle, path + '/');
      else {
        const file = await handle.getFile();
        const bytes = new Uint8Array(await file.arrayBuffer());
        try {
          files.set(path, new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes));
        } catch {
          files.set(path, bytes);
        }
      }
    }
  }
  await walk(await root.getDirectoryHandle('src'), 'src/');
  return files;
}

export async function writeFolder(root, project, files) {
  const entries = withManifest(project, files);
  const manifest = entries.get(manifestPath);
  entries.delete(manifestPath);
  entries.set(manifestPath, manifest);
  for (const [path, value] of entries) {
    const parts = sourcePath(path).split('/');
    const name = parts.pop();
    let directory = root;
    for (const part of parts) directory = await directory.getDirectoryHandle(part, { create: true });
    const file = await directory.getFileHandle(name, { create: true });
    const writer = await file.createWritable();
    try {
      await writer.write(value);
      await writer.close();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
  }
}

export function download(name, value, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function openExample(name) {
  const base = new URL('./examples/' + name + '/', document.baseURI);
  async function fetchFile(path) {
    const response = await fetch(new URL(path, base));
    if (!response.ok) throw new Error('Could not load example file: ' + path);
    return response;
  }
  const paths = await (await fetchFile('files.json')).json();
  const entries = await Promise.all(paths.map(async path => {
    const response = await fetchFile(sourcePath(path));
    return [path, /\.(?:3dm|png|jpg|webp)$/i.test(path) ?
      new Uint8Array(await response.arrayBuffer()) : await response.text()];
  }));
  return new Map(entries);
}
