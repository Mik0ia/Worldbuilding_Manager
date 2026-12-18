// Liste des personnages.
import { h, badge, emptyState } from '../ui.js';
import {
  isOwner, uid, markDirty, visibleCharacters, classById, statusOn, referenceLabel,
} from '../store.js';
import { displayValue, isEmptyValue } from './fields.js';
import { illustrationFrame } from '../images.js';

const filters = { search: '', classId: '', sort: 'name' };

// Âge du personnage à la date de référence du projet.
export function lifeSummary(c, project) {
  const label = referenceLabel(project);
  const s = statusOn(c, project.referenceYear, project.referenceMonth, project.referenceDay);
  const at = label.includes('/') ? `au ${label}` : `en ${label}`;
  if (s.status === 'unknown') return '';
  if (s.status === 'unborn') return `Pas encore né(e) ${at}`;
  if (s.status === 'dead') return `† ${c.death.y} (à ${s.age} ans)`;
  return `${s.age} ans ${at}`;
}

export function classStripe(project, c) {
  const colors = c.classIds.map((id) => classById(project, id)).filter(Boolean).map((cl) => cl.color);
  if (!colors.length) return 'var(--border)';
  if (colors.length === 1) return colors[0];
  const step = 100 / colors.length;
  return `linear-gradient(90deg, ${colors.map((col, i) => `${col} ${i * step}%, ${col} ${(i + 1) * step}%`).join(', ')})`;
}

export function renderCharacters(root, { project, go }) {
  const head = h('div', { class: 'page-head' },
    h('div', {}, h('h1', {}, 'Personnages')),
    isOwner() ? h('button', {
      class: 'btn primary',
      onclick: () => {
        const c = { id: uid('char'), name: 'Nouveau personnage', classIds: filters.classId ? [filters.classId] : [], values: {}, birth: {}, death: {} };
        project.characters.push(c);
        markDirty();
        go(`#/p/${project.id}/character/${c.id}/edit`);
      },
    }, '+ Nouveau personnage') : null);

  const search = h('input', { type: 'search', placeholder: 'Rechercher…', value: filters.search });
  const sortSel = h('select', {},
    h('option', { value: 'name', selected: filters.sort === 'name' || null }, 'Trier par nom'),
    h('option', { value: 'age', selected: filters.sort === 'age' || null }, 'Trier par âge'),
    h('option', { value: 'class', selected: filters.sort === 'class' || null }, 'Trier par classe'));
  const chips = h('div', { class: 'chips' });
  const grid = h('div', { class: 'grid chars' });
  const count = h('span', { class: 'muted small' });

  const renderChips = () => {
    chips.replaceChildren(
      h('button', { class: `chip${!filters.classId ? ' on' : ''}`, onclick: () => { filters.classId = ''; renderChips(); renderGrid(); } }, 'Toutes'),
      ...project.classes.map((cl) => h('button', {
        class: `chip${filters.classId === cl.id ? ' on' : ''}`,
        style: { '--c': cl.color },
        onclick: () => { filters.classId = cl.id; renderChips(); renderGrid(); },
      }, cl.name)),
    );
  };

  const renderGrid = () => {
    const q = filters.search.trim().toLowerCase();
    let list = visibleCharacters(project).filter((c) => {
      if (filters.classId && !c.classIds.includes(filters.classId)) return false;
      if (!q) return true;
      return [c.name, c.nativeName, c.subtitle, c.description].filter(Boolean).join(' ').toLowerCase().includes(q);
    });
    const year = project.referenceYear;
    if (filters.sort === 'age') {
      const key = (c) => (Number(c.birth.y) || 99999) * 10000 + (Number(c.birth.m) || 0) * 100 + (Number(c.birth.d) || 0);
      list = list.sort((a, b) => key(a) - key(b));
    } else if (filters.sort === 'class') {
      const order = (c) => {
        const i = project.classes.findIndex((cl) => c.classIds[0] === cl.id);
        return i === -1 ? 999 : i;
      };
      list = list.sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name, 'fr'));
    } else {
      list = list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    }
    count.textContent = `${list.length} personnage${list.length > 1 ? 's' : ''}`;
    if (!list.length) {
      grid.replaceChildren(emptyState(project.characters.length ? 'Aucun personnage ne correspond.' : 'Aucun personnage pour l\'instant.'));
      return;
    }
    grid.replaceChildren(...list.map((c) => characterCard(project, c)));
  };

  search.addEventListener('input', () => { filters.search = search.value; renderGrid(); });
  sortSel.addEventListener('change', () => { filters.sort = sortSel.value; renderGrid(); });

  renderChips();
  renderGrid();
  root.append(head, h('div', { class: 'toolbar' }, search, sortSel, count), chips, grid);
}

function characterCard(project, c) {
  const cardFields = [];
  for (const id of c.classIds) {
    const cl = classById(project, id);
    if (!cl) continue;
    for (const f of cl.fields) {
      if (f.card && !isEmptyValue(c.values[f.id])) cardFields.push({ f, v: c.values[f.id] });
    }
  }
  return h('a', { class: `card char-card${c.secret ? ' secret' : ''}`, href: `#/p/${project.id}/character/${c.id}` },
    h('div', { class: 'stripe', style: { background: classStripe(project, c) } }),
    illustrationFrame(c, 'card-illus'),
    h('div', { class: 'char-card-body' },
      h('h3', {}, c.name, c.secret ? h('span', { class: 'secret-tag', title: 'Secret' }, '🔒') : null),
      c.nativeName ? h('div', { class: 'native' }, c.nativeName) : null,
      c.subtitle ? h('div', { class: 'subtitle' }, c.subtitle) : null,
      lifeSummary(c, project) ? h('div', { class: 'life' }, lifeSummary(c, project)) : null,
      cardFields.length ? h('div', { class: 'card-fields' },
        cardFields.map(({ f, v }) => h('div', { class: 'kv' }, h('span', { class: 'k' }, f.label),
          f.type === 'character' || f.type === 'characters' || f.type === 'url'
            ? h('span', {}, f.type === 'url' ? v : [].concat(v).map((id) => (project.characters.find((x) => x.id === id) || {}).name).filter(Boolean).join(', ') || '—')
            : displayValue(project, f, v)))) : null,
      h('div', { class: 'badges' }, c.classIds.map((id) => classById(project, id)).filter(Boolean).map((cl) => badge(cl.name, cl.color)))));
}
