// Classes de personnages et leurs champs personnalisés.
import { h, select, confirmDialog, emptyState, badge } from '../ui.js';
import { isOwner, uid, markDirty } from '../store.js';
import { FIELD_TYPES, PALETTE } from '../config.js';

export function renderClasses(root, { project, rerender }) {
  const owner = isOwner();
  root.appendChild(h('div', { class: 'page-head' },
    h('div', {},
      h('h1', {}, 'Classes de personnages'),
      h('p', { class: 'muted' }, 'Une classe définit une liste de champs. Un personnage peut appartenir à plusieurs classes.')),
    owner ? h('button', {
      class: 'btn primary',
      onclick: () => {
        project.classes.push({ id: uid('cls'), name: 'Nouvelle classe', color: PALETTE[project.classes.length % PALETTE.length], fields: [] });
        markDirty();
        rerender();
      },
    }, '+ Nouvelle classe') : null));

  if (!project.classes.length) {
    root.appendChild(emptyState('Aucune classe. Exemple : « Pilote », « Lien social », « Personnage secondaire ».'));
    return;
  }

  const list = h('div', { class: 'stack' });
  project.classes.forEach((cl, index) => {
    const count = project.characters.filter((c) => c.classIds.includes(cl.id)).length;
    list.appendChild(owner ? classEditor(project, cl, index, count, rerender) : classReadOnly(cl, count));
  });
  root.appendChild(list);
}

function classReadOnly(cl, count) {
  return h('div', { class: 'card class-card', style: { '--c': cl.color } },
    h('div', { class: 'section-head' }, h('h2', {}, badge(cl.name, cl.color)), h('span', { class: 'muted small' }, `${count} personnage(s)`)),
    cl.fields.length
      ? h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Champ'), h('th', {}, 'Type'), h('th', {}, 'Choix possibles'))),
        h('tbody', {}, cl.fields.map((f) => h('tr', {},
          h('td', {}, f.label),
          h('td', {}, FIELD_TYPES[f.type] || f.type),
          h('td', { class: 'muted' }, (f.options || []).join(', '))))))
      : h('p', { class: 'muted' }, 'Aucun champ.'));
}

function classEditor(project, cl, index, count, rerender) {
  const name = h('input', { type: 'text', value: cl.name, class: 'title-input' });
  name.addEventListener('change', () => { cl.name = name.value.trim() || 'Sans nom'; markDirty(); });
  const color = h('input', { type: 'color', value: cl.color || '#4fd1c5' });
  color.addEventListener('change', () => { cl.color = color.value; markDirty(); rerender(); });

  const move = (dir) => {
    const j = index + dir;
    if (j < 0 || j >= project.classes.length) return;
    [project.classes[index], project.classes[j]] = [project.classes[j], project.classes[index]];
    markDirty();
    rerender();
  };

  const rows = cl.fields.map((f, i) => fieldRow(project, cl, f, i, rerender));

  return h('div', { class: 'card class-card', style: { '--c': cl.color } },
    h('div', { class: 'section-head' },
      h('div', { class: 'row' }, color, name),
      h('div', { class: 'row' },
        h('span', { class: 'muted small' }, `${count} personnage(s)`),
        h('button', { class: 'icon-btn', title: 'Monter', onclick: () => move(-1) }, '↑'),
        h('button', { class: 'icon-btn', title: 'Descendre', onclick: () => move(1) }, '↓'),
        h('button', {
          class: 'icon-btn',
          title: 'Supprimer la classe',
          onclick: () => confirmDialog(`Supprimer la classe « ${cl.name} » ? Les valeurs de ses champs seront perdues.`, () => {
            project.classes = project.classes.filter((x) => x.id !== cl.id);
            for (const c of project.characters) {
              c.classIds = c.classIds.filter((id) => id !== cl.id);
              for (const f of cl.fields) delete c.values[f.id];
            }
            markDirty();
            rerender();
          }),
        }, '✕'))),
    rows.length ? h('div', { class: 'field-rows' },
      h('div', { class: 'field-row head' }, h('span', {}, 'Nom du champ'), h('span', {}, 'Type'), h('span', {}, 'Choix (virgules) / classe ciblée'), h('span', { title: 'Afficher sur la carte du personnage' }, 'Carte'), h('span', {})),
      rows) : h('p', { class: 'muted' }, 'Aucun champ pour l\'instant.'),
    h('button', {
      class: 'btn small',
      onclick: () => { cl.fields.push({ id: uid('f'), label: 'Nouveau champ', type: 'text' }); markDirty(); rerender(); },
    }, '+ Champ'));
}

function fieldRow(project, cl, f, i, rerender) {
  const label = h('input', { type: 'text', value: f.label });
  label.addEventListener('change', () => { f.label = label.value.trim() || 'Champ'; markDirty(); });
  const type = select(Object.entries(FIELD_TYPES).map(([value, l]) => ({ value, label: l })), f.type);
  type.addEventListener('change', () => { f.type = type.value; markDirty(); rerender(); });
  const needsOptions = f.type === 'select' || f.type === 'multiselect';
  let options;
  if (f.type === 'character' || f.type === 'characters') {
    // Champ « Personnage » : on peut limiter le choix à une classe et le relier à un champ réciproque.
    const target = select([{ value: '', label: 'Tous les personnages' }, ...project.classes.map((c) => ({ value: c.id, label: `Classe : ${c.name}` }))], f.targetClassId || '');
    target.addEventListener('change', () => { f.targetClassId = target.value || undefined; markDirty(); });
    const candidates = [];
    for (const c2 of project.classes) {
      for (const f2 of c2.fields) {
        if (f2 !== f && (f2.type === 'character' || f2.type === 'characters')) candidates.push({ value: f2.id, label: `Réciproque : ${c2.name} › ${f2.label}` });
      }
    }
    const inverse = select([{ value: '', label: 'Pas de champ réciproque' }, ...candidates], f.inverseFieldId || '');
    inverse.title = 'Quand ce champ est rempli, le champ réciproque de l\'autre fiche est mis à jour automatiquement.';
    inverse.addEventListener('change', () => {
      const prev = f.inverseFieldId && fieldLookup(project, f.inverseFieldId);
      if (prev && prev.inverseFieldId === f.id) delete prev.inverseFieldId;
      f.inverseFieldId = inverse.value || undefined;
      const other = f.inverseFieldId && fieldLookup(project, f.inverseFieldId);
      if (other) other.inverseFieldId = f.id;
      markDirty();
      rerender();
    });
    options = h('div', { class: 'stack tight' }, target, inverse);
  } else {
    options = h('input', { type: 'text', value: (f.options || []).join(', '), disabled: !needsOptions, placeholder: needsOptions ? 'A, B, C' : '' });
    options.addEventListener('change', () => {
      f.options = options.value.split(',').map((s) => s.trim()).filter(Boolean);
      markDirty();
    });
  }
  const card = h('input', { type: 'checkbox', checked: !!f.card, title: 'Afficher sur la carte du personnage' });
  card.addEventListener('change', () => { f.card = card.checked || undefined; markDirty(); });

  const move = (dir) => {
    const j = i + dir;
    if (j < 0 || j >= cl.fields.length) return;
    [cl.fields[i], cl.fields[j]] = [cl.fields[j], cl.fields[i]];
    markDirty();
    rerender();
  };

  return h('div', { class: 'field-row' }, label, type, options, card,
    h('span', { class: 'row-actions' },
      h('button', { class: 'icon-btn', title: 'Monter', onclick: () => move(-1) }, '↑'),
      h('button', { class: 'icon-btn', title: 'Descendre', onclick: () => move(1) }, '↓'),
      h('button', {
        class: 'icon-btn',
        title: 'Supprimer le champ',
        onclick: () => { cl.fields = cl.fields.filter((x) => x !== f); markDirty(); rerender(); },
      }, '✕')));
}

function fieldLookup(project, id) {
  for (const cl of project.classes) {
    const f = cl.fields.find((x) => x.id === id);
    if (f) return f;
  }
  return null;
}
