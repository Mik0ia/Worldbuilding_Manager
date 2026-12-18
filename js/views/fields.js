// Affichage et saisie des champs personnalisés des classes.
import { h, select, badge } from '../ui.js';
import { charById, visibleCharacters } from '../store.js';

export function isEmptyValue(v) {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

export function displayValue(project, f, v) {
  if (isEmptyValue(v)) return h('span', { class: 'muted' }, '—');
  switch (f.type) {
    case 'select':
      return badge(v);
    case 'multiselect':
      return h('span', { class: 'badges' }, (Array.isArray(v) ? v : [v]).map((x) => badge(x)));
    case 'character': {
      const c = charById(project, v);
      return c ? h('a', { href: `#/p/${project.id}/character/${c.id}` }, c.name) : h('span', { class: 'muted' }, '(supprimé)');
    }
    case 'characters': {
      const list = (Array.isArray(v) ? v : [v]).map((id) => charById(project, id)).filter(Boolean);
      if (!list.length) return h('span', { class: 'muted' }, '—');
      return h('span', { class: 'link-list' }, list.map((c, i) => [i ? ', ' : '', h('a', { href: `#/p/${project.id}/character/${c.id}` }, c.name)]));
    }
    case 'boolean':
      return v ? 'Oui' : 'Non';
    case 'url':
      return h('a', { href: v, target: '_blank', rel: 'noopener' }, v);
    case 'longtext':
      return h('div', { class: 'prose' }, v);
    default:
      return String(v);
  }
}

// Crée un contrôle de saisie. getValue() renvoie la valeur saisie.
export function inputFor(project, f, value, selfId) {
  let el;
  let getValue;
  switch (f.type) {
    case 'longtext':
      el = h('textarea', { rows: 4 }, value || '');
      getValue = () => el.value;
      break;
    case 'number':
      el = h('input', { type: 'number', value: value ?? '' });
      getValue = () => (el.value === '' ? undefined : Number(el.value));
      break;
    case 'select':
      el = select([{ value: '', label: '—' }, ...(f.options || [])], value ?? '');
      getValue = () => el.value || undefined;
      break;
    case 'multiselect': {
      const current = new Set(Array.isArray(value) ? value : []);
      const boxes = (f.options || []).map((o) => {
        const cb = h('input', { type: 'checkbox', value: o, checked: current.has(o) });
        return { o, cb, el: h('label', { class: 'chip-check' }, cb, o) };
      });
      el = h('div', { class: 'chips' }, boxes.map((b) => b.el));
      getValue = () => boxes.filter((b) => b.cb.checked).map((b) => b.o);
      break;
    }
    case 'character': {
      const chars = visibleCharacters(project)
        .filter((c) => c.id !== selfId && (!f.targetClassId || c.classIds.includes(f.targetClassId)))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      el = select([{ value: '', label: '—' }, ...chars.map((c) => ({ value: c.id, label: c.name }))], value ?? '');
      getValue = () => el.value || undefined;
      break;
    }
    case 'characters': {
      const current = new Set(Array.isArray(value) ? value : (value ? [value] : []));
      const chars = visibleCharacters(project)
        .filter((c) => c.id !== selfId && (!f.targetClassId || c.classIds.includes(f.targetClassId) || current.has(c.id)))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      const boxes = chars.map((c) => {
        const cb = h('input', { type: 'checkbox', checked: current.has(c.id) });
        return { id: c.id, cb, el: h('label', { class: 'chip-check' }, cb, c.name) };
      });
      el = h('div', { class: 'chips scroll' }, boxes.length ? boxes.map((b) => b.el) : h('span', { class: 'muted small' }, 'Aucun personnage disponible.'));
      getValue = () => boxes.filter((b) => b.cb.checked).map((b) => b.id);
      break;
    }
    case 'boolean':
      el = h('input', { type: 'checkbox', checked: !!value });
      getValue = () => el.checked;
      break;
    case 'url':
      el = h('input', { type: 'url', value: value || '', placeholder: 'https://…' });
      getValue = () => el.value.trim() || undefined;
      break;
    default:
      el = h('input', { type: 'text', value: value || '' });
      getValue = () => el.value.trim() || undefined;
  }
  return { el, getValue };
}
