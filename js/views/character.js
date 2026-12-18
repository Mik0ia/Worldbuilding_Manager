// Fiche d'un personnage : consultation et modification.
import {
  h, field, select, badge, confirmDialog, numOrEmpty, toast,
} from '../ui.js';
import {
  isOwner, markDirty, charById, classById, relationIsVisible, eventIsVisible, formatDate, relationLabel, state,
  syncInverse, removeReferences,
} from '../store.js';
import { displayValue, inputFor, isEmptyValue } from './fields.js';
import { lifeSummary, classStripe } from './characters.js';
import { openRelationModal } from './relationForm.js';
import { illustrationFrame, pickAndUpload, removeImage } from '../images.js';
import { mapItemsFor } from './map.js';

const GENDERS = ['', 'Femme', 'Homme', 'Non-binaire', 'Autre', 'Inconnu'];

export function renderCharacter(root, ctx) {
  const { project, go, params } = ctx;
  const c = charById(project, params[0]);
  if (!c || (c.secret && !state.showSecrets)) {
    root.appendChild(h('div', { class: 'empty' }, 'Personnage introuvable (ou masqué car secret).'));
    return;
  }
  if (params[1] === 'edit' && isOwner()) renderEdit(root, ctx, c);
  else renderView(root, ctx, c);
}

function renderView(root, ctx, c) {
  const { project, go, rerender } = ctx;
  const back = h('a', { class: 'back', href: `#/p/${project.id}/characters` }, '← Tous les personnages');

  const actions = isOwner() ? h('div', { class: 'row' },
    h('button', { class: 'btn', onclick: () => go(`#/p/${project.id}/character/${c.id}/edit`) }, 'Modifier'),
    h('button', {
      class: 'btn danger ghost',
      onclick: () => confirmDialog(`Supprimer « ${c.name} » et toutes ses relations ?`, () => {
        project.characters = project.characters.filter((x) => x.id !== c.id);
        project.relations = project.relations.filter((r) => r.from !== c.id && r.to !== c.id);
        for (const ev of project.events) ev.characterIds = ev.characterIds.filter((id) => id !== c.id);
        removeReferences(project, c.id);
        markDirty();
        go(`#/p/${project.id}/characters`);
      }),
    }, 'Supprimer')) : null;

  const lifeBits = [];
  if (c.birth.y) lifeBits.push(`Naissance : ${formatDate(c.birth)}`);
  if (c.death.y) lifeBits.push(`Mort : ${formatDate(c.death)}`);
  if (c.gender) lifeBits.push(c.gender);

  const header = h('div', { class: 'char-header card' },
    h('div', { class: 'stripe', style: { background: classStripe(project, c) } }),
    h('div', { class: 'char-header-inner' },
      h('div', { class: 'illus-block' },
        illustrationFrame(c, 'big'),
        isOwner() ? h('div', { class: 'row' },
          h('button', { class: 'btn small', onclick: () => pickAndUpload(project, c, rerender) }, c.image ? 'Changer l\'image' : 'Charger une image'),
          c.image ? h('button', { class: 'btn small ghost', onclick: () => removeImage(c, rerender) }, 'Retirer') : null) : null),
      h('div', { class: 'grow' },
        h('h1', {}, c.name, c.secret ? h('span', { class: 'secret-tag' }, ' 🔒 secret') : null),
        c.nativeName ? h('div', { class: 'native big' }, c.nativeName) : null,
        c.subtitle ? h('div', { class: 'subtitle' }, c.subtitle) : null,
        h('div', { class: 'badges' }, c.classIds.map((id) => classById(project, id)).filter(Boolean).map((cl) => badge(cl.name, cl.color))),
        lifeSummary(c, project) ? h('div', { class: 'life big' }, lifeSummary(c, project)) : null,
        lifeBits.length ? h('div', { class: 'muted small' }, lifeBits.join(' · ')) : null),
      actions));

  const sections = [];
  if (c.description) sections.push(section('Description', h('div', { class: 'prose' }, c.description)));

  for (const id of c.classIds) {
    const cl = classById(project, id);
    if (!cl || !cl.fields.length) continue;
    sections.push(section(cl.name, h('dl', { class: 'fields' },
      cl.fields.map((f) => [h('dt', {}, f.label), h('dd', {}, displayValue(project, f, c.values[f.id]))]))));
  }

  sections.push(relationsSection(project, c, rerender));

  const events = project.events.filter((e) => e.characterIds.includes(c.id) && eventIsVisible(e))
    .sort((a, b) => a.year - b.year);
  if (events.length) {
    sections.push(section('Chronologie', h('ul', { class: 'event-list' },
      events.map((e) => h('li', {},
        h('a', { class: 'year-link', href: `#/p/${project.id}/timeline/${e.year}` }, e.endYear ? `${e.year}–${e.endYear}` : String(e.year)),
        h('span', {}, e.title),
        e.secret ? h('span', { class: 'secret-tag' }, ' 🔒') : null)))));
  }

  const onMap = mapItemsFor(project, c.id);
  if (onMap.length) {
    sections.push(section('Sur la carte', h('ul', { class: 'event-list' }, onMap.map((it) => h('li', {},
      h('span', { class: 'year-link' }, it.start ? (it.end ? `${it.start}–${it.end}` : `${it.start}–`) : '—'),
      h('a', { href: `#/p/${project.id}/map/${it.start || project.referenceYear}/${it.id}` }, `${it.name} →`))))));
  }

  if (c.notes) sections.push(section('Notes', h('div', { class: 'prose' }, c.notes)));

  root.append(back, header, h('div', { class: 'sections' }, sections));
}

function section(title, body, extra) {
  return h('section', { class: 'card section' }, h('div', { class: 'section-head' }, h('h2', {}, title), extra || null), body);
}

function relationsSection(project, c, rerender) {
  const rels = project.relations.filter((r) => (r.from === c.id || r.to === c.id) && relationIsVisible(project, r));
  const addBtn = isOwner()
    ? h('button', { class: 'btn small', onclick: () => openRelationModal(project, { fixedId: c.id }, rerender) }, '+ Relation')
    : null;

  if (!rels.length) return section('Relations', h('p', { class: 'muted' }, 'Aucune relation.'), addBtn);

  const groups = project.relationTypes.map((t) => ({ t, list: rels.filter((r) => r.typeId === t.id) })).filter((g) => g.list.length);
  return section('Relations', h('div', { class: 'rel-groups' },
    groups.map(({ t, list }) => h('div', { class: 'rel-group' },
      h('h3', {}, h('a', { href: `#/p/${project.id}/relations/${t.id}` }, t.name)),
      h('ul', { class: 'rel-list' }, list.map((r) => {
        const otherId = r.from === c.id ? r.to : r.from;
        const other = charById(project, otherId);
        const period = r.start || r.end ? ` (${r.start || '?'}–${r.end || ''})` : '';
        return h('li', {},
          h('span', { class: 'rel-label' }, relationLabel(project, r, c.id)),
          other ? h('a', { href: `#/p/${project.id}/character/${other.id}` }, other.name) : '?',
          period ? h('span', { class: 'muted' }, period) : null,
          r.note ? h('span', { class: 'muted' }, ` — ${r.note}`) : null,
          r.secret ? h('span', { class: 'secret-tag' }, ' 🔒') : null,
          isOwner() ? h('span', { class: 'row-actions' },
            h('button', { class: 'icon-btn', title: 'Modifier', onclick: () => openRelationModal(project, { fixedId: c.id, relation: r }, rerender) }, '✎'),
            h('button', {
              class: 'icon-btn',
              title: 'Supprimer',
              onclick: () => { project.relations = project.relations.filter((x) => x !== r); markDirty(); rerender(); },
            }, '✕')) : null);
      }))))), addBtn);
}

function renderEdit(root, ctx, c) {
  const { project, go } = ctx;
  const name = h('input', { type: 'text', value: c.name });
  const nativeName = h('input', { type: 'text', value: c.nativeName || '', placeholder: 'ex. 綾瀬 紡' });
  const subtitle = h('input', { type: 'text', value: c.subtitle || '', placeholder: 'Rôle en quelques mots' });
  const gender = select(GENDERS.map((g) => ({ value: g, label: g || '—' })), c.gender || '');
  const secret = h('input', { type: 'checkbox', checked: !!c.secret });

  const dateInputs = (d) => {
    const y = h('input', { type: 'number', placeholder: 'Année', value: d.y ?? '' });
    const m = h('input', { type: 'number', placeholder: 'Mois', min: 1, max: 12, value: d.m ?? '' });
    const dd = h('input', { type: 'number', placeholder: 'Jour', min: 1, max: 31, value: d.d ?? '' });
    const approx = h('input', { type: 'checkbox', checked: !!d.approx });
    const el = h('div', { class: 'date-row' }, y, m, dd, h('label', { class: 'check' }, approx, 'environ'));
    const get = () => {
      const out = { y: numOrEmpty(y.value), m: numOrEmpty(m.value), d: numOrEmpty(dd.value) };
      if (approx.checked) out.approx = true;
      return out.y ? out : {};
    };
    return { el, get };
  };
  const birth = dateInputs(c.birth);
  const death = dateInputs(c.death);

  const selected = new Set(c.classIds);
  const draft = { ...c.values };
  const fieldsBox = h('div', { class: 'stack' });
  let fieldControls = [];
  const renderFields = () => {
    fieldControls = [];
    const blocks = [];
    for (const cl of project.classes) {
      if (!selected.has(cl.id) || !cl.fields.length) continue;
      const rows = cl.fields.map((f) => {
        const ctl = inputFor(project, f, draft[f.id], c.id);
        fieldControls.push({ f, ctl });
        return field(f.label, ctl.el);
      });
      blocks.push(h('fieldset', { class: 'class-fields', style: { '--c': cl.color } }, h('legend', {}, cl.name), rows));
    }
    fieldsBox.replaceChildren(...blocks);
  };
  const classChecks = h('div', { class: 'chips' }, project.classes.map((cl) => {
    const cb = h('input', { type: 'checkbox', checked: selected.has(cl.id) });
    cb.addEventListener('change', () => {
      // On conserve ce qui a été saisi avant de redessiner les champs.
      for (const { f, ctl } of fieldControls) draft[f.id] = ctl.getValue();
      if (cb.checked) selected.add(cl.id); else selected.delete(cl.id);
      renderFields();
    });
    return h('label', { class: 'chip-check', style: { '--c': cl.color } }, cb, cl.name);
  }));
  renderFields();

  const description = h('textarea', { rows: 6 }, c.description || '');
  const notes = h('textarea', { rows: 5 }, c.notes || '');

  const apply = () => {
    if (!name.value.trim()) { toast('Le nom est obligatoire.', 'error'); return; }
    c.name = name.value.trim();
    c.nativeName = nativeName.value.trim() || undefined;
    c.subtitle = subtitle.value.trim() || undefined;
    c.gender = gender.value || undefined;
    c.secret = secret.checked || undefined;
    c.birth = birth.get();
    c.death = death.get();
    c.classIds = project.classes.filter((cl) => selected.has(cl.id)).map((cl) => cl.id);
    for (const { f, ctl } of fieldControls) draft[f.id] = ctl.getValue();
    // Les champs des classes retirées disparaissent : on les traite comme vidés.
    const kept = new Set(project.classes.filter((cl) => selected.has(cl.id)).flatMap((cl) => cl.fields.map((f) => f.id)));
    for (const cl of project.classes) {
      for (const f of cl.fields) {
        if (f.type !== 'character' && f.type !== 'characters') continue;
        const next = kept.has(f.id) ? draft[f.id] : undefined;
        syncInverse(project, c, f, c.values[f.id], next);
      }
    }
    c.values = draft;
    // Nettoie les valeurs vides.
    for (const k of Object.keys(c.values)) if (isEmptyValue(c.values[k])) delete c.values[k];
    c.description = description.value.trim() || undefined;
    c.notes = notes.value.trim() || undefined;
    markDirty();
    go(`#/p/${project.id}/character/${c.id}`);
  };

  root.append(
    h('a', { class: 'back', href: `#/p/${project.id}/character/${c.id}` }, '← Retour à la fiche'),
    h('div', { class: 'page-head' }, h('h1', {}, `Modifier : ${c.name}`),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost', onclick: () => go(`#/p/${project.id}/character/${c.id}`) }, 'Annuler'),
        h('button', { class: 'btn primary', onclick: apply }, 'Appliquer'))),
    h('div', { class: 'card form-card stack' },
      h('div', { class: 'grid-2' },
        field('Nom', name),
        field('Nom en écriture originale', nativeName),
        field('Rôle / sous-titre', subtitle),
        field('Genre', gender),
        field('Naissance', birth.el, 'Seule l\'année est nécessaire pour calculer les âges.'),
        field('Mort', death.el)),
      h('label', { class: 'check' }, secret, 'Personnage secret (masqué tant que « Secrets » est désactivé)'),
      field('Classes', classChecks),
      fieldsBox,
      field('Description', description),
      field('Notes', notes)),
    h('div', { class: 'row end' },
      h('button', { class: 'btn ghost', onclick: () => go(`#/p/${project.id}/character/${c.id}`) }, 'Annuler'),
      h('button', { class: 'btn primary', onclick: apply }, 'Appliquer')),
  );
  if (!project.classes.length) {
    toast('Astuce : crée des classes dans l\'onglet « Classes » pour ajouter des champs personnalisés.', 'info');
  }
}
