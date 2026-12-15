import { init, parse } from 'es-module-lexer';
import { sourcePath } from './project.js';

export function browserModules(files) {
  const urls = new Map();
  async function resolve(path, ancestors) {
    if (ancestors.includes(path)) throw new Error('Circular source imports: ' + [...ancestors, path].join(' → '));
    if (urls.has(path)) return urls.get(path);
    let source = files.get(path);
    if (typeof source !== 'string') throw new Error('Missing JS source: ' + path);
    await init;
    const [imports] = parse(source);
    for (const item of [...imports].reverse()) {
      if (item.d === -2) continue;
      if (!item.n?.match(/^\.\.?\//)) throw new Error('Use relative project source imports in ' + path);
      const target = new URL(item.n, 'https://project.local/' + path);
      if (target.search || target.hash || target.origin !== 'https://project.local') {
        throw new Error('Invalid source import: ' + item.n);
      }
      const url = await resolve(sourcePath(decodeURIComponent(target.pathname.slice(1))), [...ancestors, path]);
      source = source.slice(0, item.s) + (item.d < 0 ? url : JSON.stringify(url)) + source.slice(item.e);
    }
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    urls.set(path, url);
    return url;
  }
  return {
    async load(path) { return import(/* @vite-ignore */ await resolve(path, [])); },
    dispose() { for (const url of urls.values()) URL.revokeObjectURL(url); },
  };
}
