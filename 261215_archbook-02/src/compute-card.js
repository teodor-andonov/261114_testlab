import { ArrowDown, ArrowUp, CirclePower, Eye, EyeOff, ExternalLink, FileCode, Pause, Play, RefreshCw, Unlink } from 'lucide';
import { iconButton, node } from './dom.js';
import { renderControls } from './controls.js';

export function computeCard(compute, context, participation) {
  const { stage, module } = context;
  const key = participation ? participation.objectId + '/' + compute.id : compute.id;
  const card = node('details', undefined, { open: !participation || context.expanded.has(key) });
  card.className = 'compute-card';
  card.dataset.role = participation?.role ?? '';
  card.ontoggle = () => card.open ? context.expanded.add(key) : context.expanded.delete(key);

  const state = stage?.state ?? 'pending';
  const summary = node('summary');
  summary.append(node('span', compute.name), node('small', participation ?
    (participation.role === 'read' ? 'Read only' : participation.role === 'write' ? 'Write' : 'Pending binding') + ' · ' + state : state));
  const tools = node('div', undefined, { className: 'stack-actions' });
  const enabled = compute.enabled !== false;
  tools.append(iconButton(CirclePower, (enabled ? 'Disable ' : 'Enable ') + compute.name, context.toggleEnabled, enabled),
    iconButton(compute.paused ? Play : Pause, (compute.paused ? 'Resume ' : 'Pause ') + compute.name, context.togglePaused, !!compute.paused),
    iconButton(RefreshCw, 'Recompute ' + compute.name, context.recompute));
  if (participation) {
    const up = iconButton(ArrowUp, 'Move ' + compute.name + ' up', () => participation.move(-1));
    const down = iconButton(ArrowDown, 'Move ' + compute.name + ' down', () => participation.move(1));
    up.disabled = participation.index === 0;
    down.disabled = participation.index === participation.count - 1;
    tools.append(
      iconButton(participation.preview ? EyeOff : Eye, (participation.preview ? 'Close preview of ' : 'Preview stage of ') + compute.name,
        participation.togglePreview, participation.preview),
      up, down, iconButton(Unlink, 'Clear bindings to ' + participation.name, participation.detach),
      iconButton(ExternalLink, 'Inspect ' + compute.name, context.inspect));
  }
  const source = iconButton(FileCode, 'Locate source ' + compute.source, context.locateSource);
  source.classList.add('source-link');
  source.append(node('span', compute.source));
  const body = node('div', undefined, { className: 'compute-parameters' });
  try { body.append(...renderControls(module, compute, context)); }
  catch (error) { body.append(node('p', 'Invalid compute controls · ' + error.message)); }
  card.append(summary, tools, source);
  if (stage?.message) card.append(node('p', stage.message, { className: 'compute-message' }));
  card.append(body);
  return card;
}
