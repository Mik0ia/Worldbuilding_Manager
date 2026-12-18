// Petites aides pour construire l'interface sans framework.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'style' && typeof value === 'object') {
      for (const [prop, v] of Object.entries(value)) {
        if (prop.startsWith('--')) el.style.setProperty(prop, v);
        else el.style[prop] = v;
      }
    }
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'value') el.value = value;
    else if (key === 'checked') el.checked = !!value;
    else if (key === 'html') el.innerHTML = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  appendChildren(el, children);
  return el;
}

function appendChildren(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

let toastTimer = null;
export function toast(message, kind = 'info') {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = `toast ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast hidden'; }, kind === 'error' ? 7000 : 3000);
}

// Fenêtre modale simple. content : élément DOM. Renvoie une fonction de fermeture.
export function modal(title, content, { wide = false } = {}) {
  const overlay = h('div', { class: 'modal-overlay' });
  const close = () => overlay.remove();
  const box = h('div', { class: `modal${wide ? ' wide' : ''}` },
    h('div', { class: 'modal-head' },
      h('h3', {}, title),
      h('button', { class: 'icon-btn', title: 'Fermer', onclick: close }, '✕')),
    content);
  overlay.appendChild(box);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  document.body.appendChild(overlay);
  const first = box.querySelector('input, select, textarea');
  if (first) setTimeout(() => first.focus(), 30);
  return close;
}

export function confirmDialog(message, onYes, yesLabel = 'Supprimer') {
  let close;
  const body = h('div', {},
    h('p', {}, message),
    h('div', { class: 'row end' },
      h('button', { class: 'btn ghost', onclick: () => close() }, 'Annuler'),
      h('button', { class: 'btn danger', onclick: () => { close(); onYes(); } }, yesLabel)));
  close = modal('Confirmation', body);
}

export function field(label, input, hint) {
  return h('label', { class: 'field' },
    h('span', { class: 'field-label' }, label),
    input,
    hint ? h('span', { class: 'field-hint' }, hint) : null);
}

export function select(options, value, attrs = {}) {
  return h('select', attrs,
    options.map((o) => {
      const opt = typeof o === 'string' ? { value: o, label: o } : o;
      return h('option', { value: opt.value, selected: String(opt.value) === String(value) ? true : null }, opt.label);
    }));
}

export function numOrEmpty(v) {
  if (v === '' || v === null || v === undefined) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export function badge(text, color) {
  return h('span', { class: 'badge', style: color ? { '--c': color } : null }, text);
}

export function emptyState(text) {
  return h('div', { class: 'empty' }, text);
}
