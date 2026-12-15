import { createElement } from 'lucide';

export const byId = id => document.getElementById(id);

export function node(tag, text, props = {}) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return Object.assign(element, props);
}

export const button = (text, onclick) => node('button', text, { type: 'button', onclick });

export function field(label, input, onCommit) {
  if (onCommit) input.onchange = () => onCommit(input);
  if (!input.hasAttribute('aria-label')) input.setAttribute('aria-label', label);
  const wrapper = node('label', label);
  wrapper.append(input);
  return wrapper;
}

export function select(options, value, onChange) {
  const control = node('select');
  for (const [key, label] of options) control.append(new Option(label, key));
  control.value = value;
  control.onchange = () => onChange(control.value);
  return control;
}

export const icon = glyph => createElement(glyph, { class: 'ui-icon', 'aria-hidden': 'true', focusable: 'false' });

export function iconButton(glyph, label, handler, pressed) {
  const control = button('', handler);
  control.className = 'icon-button';
  control.title = label;
  control.setAttribute('aria-label', label);
  if (pressed !== undefined) control.setAttribute('aria-pressed', String(pressed));
  control.append(icon(glyph));
  return control;
}
