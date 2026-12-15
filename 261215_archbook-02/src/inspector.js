import { ArrowLeft, Plus } from 'lucide';
import { button, iconButton, node } from './dom.js';
import { computeCard } from './compute-card.js';
import { stackId } from './project.js';

export function renderInspector(host, ctx) {
  const { object, file } = ctx;
  host.replaceChildren();
  const heading = node('div', undefined, { className: 'inspector-head' });
  if (ctx.canGoBack) heading.append(iconButton(ArrowLeft, 'Previous inspection', ctx.back));
  if (!object) {
    if (file) {
      heading.append(node('h3', file.path.split('/').at(-1)));
      host.append(heading, node('p', file.path),
        node('p', file.content === undefined ? 'Missing source' : typeof file.content === 'string' ? 'Text source' : 'Binary source'));
      if (file.content !== undefined) host.append(button('Download source file', () => ctx.openFile(file.path)));
    } else {
      host.append(heading, node('p', 'Select an object or source file in Explorer.'));
    }
    return;
  }

  heading.append(node('h3', object.name));
  host.append(heading, node('p', object.type + ' Object'), node('code', object.id));
  if (object.type === 'Compute') {
    host.append(computeCard(object, ctx.computeContext(object)));
    const related = ctx.objects.filter(target => target.stack?.some(entry => stackId(entry) === object.id));
    if (related.length) host.append(node('h3', 'Participating objects'));
    for (const target of related) {
      const role = ctx.role(object.id, target.id);
      host.append(button(target.name + ' · ' + (role === 'read' ? 'Read only' : role), () => ctx.pick(target.id)));
    }
    return;
  }

  const data = ctx.data;
  if (object.type === 'View' && data?.models) {
    for (const issue of ctx.viewIssues()) host.append(node('p', issue));
    host.append(node('p', data.projection + ' · ' + (data.style ?? 'shaded') + ' · ' + (data.scale ?? 25) + ' model units high'));
    for (const id of data.models) {
      const target = ctx.objectFor(id);
      host.append(target?.type === 'Model' ? button(target.name, () => ctx.pick(id)) : node('p', 'Missing Model · ' + id));
    }
  }
  if (object.type === 'Canvas' && data?.items) {
    host.append(node('p', data.width + ' × ' + data.height + ' · ' + data.items.length + ' items'));
    for (const issue of ctx.composition().issues) host.append(node('p', issue));
    for (const item of data.items) {
      const target = ctx.objectFor(item.ref);
      const itemControl = button(item.id + ' · ' + item.type, () => ctx.selectCanvasItem(item.id));
      itemControl.setAttribute('aria-pressed', String(item.id === ctx.canvasItem));
      host.append(itemControl);
      if (target && item.id === ctx.canvasItem) host.append(button('Inspect ' + target.name, () => ctx.pick(target.id)));
    }
  }
  if (data?.elements) {
    const summary = node('p');
    summary.dataset.elementSummary = data.elements.length;
    const ids = node('p');
    ids.dataset.elementIds = '';
    host.append(summary, ids);
    updateInspectorSelection(host, ctx.selection);
  }
  const title = node('div', undefined, { className: 'stack-title' });
  title.append(node('h3', 'Compute stack'), iconButton(Plus, 'Add compute to ' + object.name, () => ctx.add(object)));
  host.append(title);
  for (const [index, entry] of object.stack.entries()) {
    const compute = ctx.objectFor(stackId(entry));
    if (!compute) continue;
    const preview = ctx.isPreview(object.id, compute.id);
    host.append(computeCard(compute, ctx.computeContext(compute), {
      objectId: object.id, name: object.name, role: ctx.role(compute.id, object.id), index, count: object.stack.length, preview,
      move: offset => ctx.move(object, index, offset),
      detach: () => ctx.detach(object, compute),
      togglePreview: () => ctx.togglePreview(object.id, compute.id),
    }));
  }
}

export function updateInspectorSelection(host, selection) {
  const summary = host.querySelector('[data-element-summary]');
  if (!summary) return;
  summary.textContent = summary.dataset.elementSummary + ' elements · ' + selection.size + ' selected';
  const ids = [...selection];
  const selected = host.querySelector('[data-element-ids]');
  selected.hidden = !ids.length;
  selected.textContent = ids.slice(0, 4).join(', ') + (ids.length > 4 ? ', +' + (ids.length - 4) : '');
}
