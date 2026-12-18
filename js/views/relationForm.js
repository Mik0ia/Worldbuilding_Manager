// Fenêtre d'ajout ou de modification d'une relation.
import { h, field, select, modal, numOrEmpty, toast } from '../ui.js';
import { uid, markDirty, visibleCharacters, charById } from '../store.js';

// opts : { typeId, fixedId, relation } — relation pour modifier une relation existante.
export function openRelationModal(project, opts, onDone) {
  const types = project.relationTypes;
  if (!types.length) { toast('Crée d\'abord un onglet de relations.', 'error'); return; }
  const existing = opts.relation || null;
  const chars = visibleCharacters(project).slice().sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const charOptions = chars.map((c) => ({ value: c.id, label: c.name }));

  // Personnage A : celui depuis lequel on lit la relation.
  let aId = opts.fixedId || (existing ? existing.from : '');
  let bId = existing ? existing.to : '';
  let dir = 'fwd';
  if (existing && opts.fixedId && existing.to === opts.fixedId) {
    aId = existing.to;
    bId = existing.from;
    dir = 'rev';
  }

  const typeSel = select(types.map((t) => ({ value: t.id, label: t.name })), existing ? existing.typeId : (opts.typeId || types[0].id));
  const kindSel = h('select');
  const aSel = select([{ value: '', label: '— choisir —' }, ...charOptions], aId);
  const bSel = select([{ value: '', label: '— choisir —' }, ...charOptions], bId);
  if (opts.fixedId) aSel.disabled = true;
  const start = h('input', { type: 'number', placeholder: 'ex. 1986', value: existing ? existing.start ?? '' : '' });
  const end = h('input', { type: 'number', placeholder: 'ex. 2005', value: existing ? existing.end ?? '' : '' });
  const note = h('input', { type: 'text', placeholder: 'Précision facultative', value: existing ? existing.note || '' : '' });
  const secret = h('input', { type: 'checkbox', checked: existing ? !!existing.secret : false });

  const fillKinds = () => {
    const type = types.find((t) => t.id === typeSel.value);
    const options = [];
    for (const k of type.kinds) {
      options.push({ value: `${k.id}|fwd`, label: k.label });
      if (!k.symmetric) options.push({ value: `${k.id}|rev`, label: k.reverseLabel || `(inverse) ${k.label}` });
    }
    kindSel.replaceChildren(...options.map((o) => h('option', { value: o.value }, o.label)));
    if (existing && existing.typeId === type.id) {
      const want = `${existing.kindId}|${dir}`;
      if (options.some((o) => o.value === want)) kindSel.value = want;
    }
  };
  typeSel.addEventListener('change', fillKinds);
  fillKinds();

  const btn = h('button', { class: 'btn primary', type: 'submit' }, existing ? 'Modifier' : 'Ajouter');
  const form = h('form', { class: 'stack' },
    field('Onglet de relations', typeSel),
    h('div', { class: 'relation-sentence' },
      field('Personnage', aSel),
      field('est…', kindSel),
      field('Autre personnage', bSel)),
    h('div', { class: 'row' }, field('Depuis (année)', start), field('Jusqu\'à (année)', end)),
    field('Note', note),
    h('label', { class: 'check' }, secret, 'Secret (masqué tant que « Secrets » est désactivé)'),
    h('div', { class: 'row end' }, btn));

  const close = modal(existing ? 'Modifier la relation' : 'Nouvelle relation', form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const a = aSel.value;
    const b = bSel.value;
    if (!a || !b) { toast('Choisis les deux personnages.', 'error'); return; }
    if (a === b) { toast('Une relation relie deux personnages différents.', 'error'); return; }
    const [kindId, d] = kindSel.value.split('|');
    const rel = existing || { id: uid('rel') };
    rel.typeId = typeSel.value;
    rel.kindId = kindId;
    rel.from = d === 'fwd' ? a : b;
    rel.to = d === 'fwd' ? b : a;
    rel.start = numOrEmpty(start.value);
    rel.end = numOrEmpty(end.value);
    rel.note = note.value.trim() || undefined;
    rel.secret = secret.checked || undefined;
    if (!existing) project.relations.push(rel);
    markDirty();
    close();
    onDone && onDone();
  });
}

export function describeRelation(project, r) {
  const a = charById(project, r.from);
  const b = charById(project, r.to);
  return { a, b };
}
