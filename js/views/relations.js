// Onglets de relations : schéma interactif, types de liens et liste des relations.
import {
  h, select, confirmDialog, emptyState, toast,
} from '../ui.js';
import {
  isOwner, uid, markDirty, charById, classById, relationIsVisible, statusAt,
} from '../store.js';
import { PALETTE } from '../config.js';
import { openRelationModal } from './relationForm.js';
import { imageUrl, placeholderDataUrl } from '../images.js';

const viewOptions = { yearFilter: false, year: null, labels: true };

export function renderRelations(root, ctx) {
  const { project, go, params, rerender } = ctx;
  const owner = isOwner();
  const types = project.relationTypes;
  let type = types.find((t) => t.id === params[0]) || types[0];
  if (viewOptions.year === null) viewOptions.year = project.referenceYear;

  const tabs = h('div', { class: 'subtabs' },
    types.map((t) => h('a', { class: `subtab${type && t.id === type.id ? ' active' : ''}`, href: `#/p/${project.id}/relations/${t.id}` }, t.name)),
    owner ? h('button', {
      class: 'subtab add',
      onclick: () => {
        const t = { id: uid('rt'), name: 'Nouvel onglet', layout: 'network', kinds: [{ id: uid('k'), label: 'lié à', reverseLabel: 'lié à', symmetric: true, structural: false }] };
        project.relationTypes.push(t);
        markDirty();
        go(`#/p/${project.id}/relations/${t.id}`);
      },
    }, '+ Onglet') : null);

  root.append(h('div', { class: 'page-head' }, h('h1', {}, 'Relations')), tabs);
  if (!type) { root.appendChild(emptyState('Aucun onglet de relations.')); return; }

  const rels = project.relations.filter((r) => r.typeId === type.id && relationIsVisible(project, r));
  const graphBox = h('div', { class: 'graph' });
  const info = h('div', { class: 'graph-info muted small' }, 'Clique sur un personnage pour le sélectionner.');

  // Options d'affichage
  const yearToggle = h('input', { type: 'checkbox', checked: viewOptions.yearFilter });
  const yearInput = h('input', { type: 'number', value: viewOptions.year, class: 'year-input' });
  const labelsToggle = h('input', { type: 'checkbox', checked: viewOptions.labels });
  yearToggle.addEventListener('change', () => { viewOptions.yearFilter = yearToggle.checked; rerender(); });
  yearInput.addEventListener('change', () => { viewOptions.year = Number(yearInput.value) || project.referenceYear; rerender(); });
  labelsToggle.addEventListener('change', () => { viewOptions.labels = labelsToggle.checked; rerender(); });

  const legend = h('div', { class: 'legend' }, type.kinds.map((k, i) => h('div', { class: 'legend-item' },
    h('span', { class: `legend-line${k.symmetric ? ' dashed' : ''}`, style: { '--c': kindColor(i) } }),
    k.symmetric ? k.label : `${k.label} / ${k.reverseLabel || '—'}`)));

  const side = h('aside', { class: 'side stack' },
    h('div', { class: 'card stack' },
      h('h3', {}, 'Affichage'),
      h('label', { class: 'check' }, yearToggle, 'Afficher l\'état à l\'année'),
      yearInput,
      h('label', { class: 'check' }, labelsToggle, 'Afficher les libellés des liens'),
      h('h3', {}, 'Légende'),
      legend,
      info),
    owner ? typeEditor(project, type, rerender, go) : null);

  const layout = h('div', { class: 'relations-layout' }, h('div', { class: 'graph-wrap card' }, graphBox), side);
  root.appendChild(layout);
  root.appendChild(relationsTable(project, type, rels, rerender));

  if (!rels.length) {
    graphBox.appendChild(emptyState(owner ? 'Aucune relation dans cet onglet. Ajoute-en une ci-dessous.' : 'Aucune relation dans cet onglet.'));
    return;
  }
  drawGraph(project, type, rels, graphBox, info);
}

function kindColor(i) {
  return PALETTE[(i + 3) % PALETTE.length];
}

function drawGraph(project, type, rels, box, info) {
  if (!window.vis) { box.appendChild(emptyState('Bibliothèque de graphes indisponible.')); return; }
  const year = viewOptions.year;
  const activeRels = viewOptions.yearFilter
    ? rels.filter((r) => (!r.start || r.start <= year) && (!r.end || r.end >= year))
    : rels;

  const nodeIds = new Set();
  for (const r of activeRels) { nodeIds.add(r.from); nodeIds.add(r.to); }

  // Niveaux pour la vue en arbre.
  const level = {};
  for (const id of nodeIds) level[id] = 0;
  if (type.layout === 'tree') {
    const kinds = Object.fromEntries(type.kinds.map((k) => [k.id, k]));
    for (let iter = 0; iter < nodeIds.size * 2 + 5; iter++) {
      let changed = false;
      for (const r of activeRels) {
        const k = kinds[r.kindId];
        if (!k) continue;
        if (k.structural && !k.symmetric) {
          if (level[r.to] < level[r.from] + 1) { level[r.to] = level[r.from] + 1; changed = true; }
        } else if (k.symmetric) {
          const m = Math.max(level[r.from], level[r.to]);
          if (level[r.from] !== m || level[r.to] !== m) { level[r.from] = m; level[r.to] = m; changed = true; }
        }
      }
      if (!changed) break;
    }
  }

  const nodes = [...nodeIds].map((id) => {
    const c = charById(project, id);
    const cl = c && c.classIds.length ? classById(project, c.classIds[0]) : null;
    const color = cl ? cl.color : '#a0aec0';
    let opacity = 1;
    let suffix = '';
    if (viewOptions.yearFilter && c) {
      const s = statusAt(c, year);
      if (s.status === 'unborn') { opacity = 0.25; suffix = '\n(pas né)'; }
      else if (s.status === 'dead') { opacity = 0.45; suffix = '\n†'; }
      else if (s.age !== null) suffix = `\n${s.age} ans`;
    }
    const name = c ? c.name : '?';
    const placeholder = placeholderDataUrl(name);
    const node = {
      id,
      shape: 'image',
      image: imageUrl(c && c.image) || placeholder,
      brokenImage: placeholder,
      size: 42,
      label: `${name}${suffix}`,
      title: c && c.subtitle ? c.subtitle : undefined,
      opacity,
      borderWidth: 2,
      shapeProperties: { useBorderWithImage: true, interpolation: true },
      color: { border: color, background: '#ffffff', highlight: { border: '#ffffff', background: '#ffffff' } },
      font: { color: '#e6edf7', face: 'system-ui, sans-serif', size: 13, background: '#1a2233', vadjust: 4 },
      widthConstraint: { maximum: 140 },
    };
    return node;
  });

  const edges = activeRels.map((r) => {
    const i = type.kinds.findIndex((k) => k.id === r.kindId);
    const k = type.kinds[i];
    const color = kindColor(Math.max(i, 0));
    const edge = {
      id: r.id,
      from: r.from,
      to: r.to,
      arrows: k && !k.symmetric ? { to: { enabled: true, scaleFactor: 0.6 } } : undefined,
      dashes: !!(k && k.symmetric),
      color: { color, highlight: color, opacity: r.secret ? 0.5 : 0.9 },
      width: 1.6,
      label: viewOptions.labels && k && !(type.layout === 'tree' && k.symmetric) ? k.label : undefined,
      font: { color: '#a9b4c6', size: 11, strokeWidth: 3, strokeColor: '#0f1522', align: 'middle' },
    };
    if (type.layout === 'tree' && k && k.symmetric) edge.smooth = { type: 'curvedCW', roundness: 0.12 };
    return edge;
  });

  let positions = null;
  if (type.layout === 'tree') {
    const kinds = Object.fromEntries(type.kinds.map((k) => [k.id, k]));
    positions = treePositions([...nodeIds], activeRels, kinds, level, (id) => (charById(project, id) || {}).name || '');
    for (const n of nodes) Object.assign(n, positions[n.id]);
  }

  const options = type.layout === 'tree'
    ? {
      layout: { hierarchical: { enabled: false } },
      physics: { enabled: false },
      edges: { smooth: { type: 'cubicBezier', forceDirection: 'vertical', roundness: 0.45 } },
      interaction: { hover: true },
    }
    : {
      physics: { enabled: true, barnesHut: { gravitationalConstant: -6000, springLength: 160 }, stabilization: { iterations: 400 } },
      edges: { smooth: { type: 'dynamic' } },
      interaction: { hover: true },
    };

  options.nodes = { scaling: { label: { drawThreshold: 3 } } };
  const network = new window.vis.Network(box, { nodes, edges }, options);
  if (positions) {
    network.once('afterDrawing', () => network.fit({ animation: false }));
  } else {
    network.once('stabilizationIterationsDone', () => {
      network.setOptions({ physics: false });
      network.fit({ animation: false });
    });
  }
  network.on('click', (p) => {
    if (!p.nodes.length) { info.replaceChildren('Clique sur un personnage pour le sélectionner.'); return; }
    const c = charById(project, p.nodes[0]);
    if (!c) return;
    info.replaceChildren(
      h('strong', {}, c.name),
      c.subtitle ? h('div', {}, c.subtitle) : null,
      h('a', { href: `#/p/${project.id}/character/${c.id}` }, 'Ouvrir la fiche →'));
  });
}

function typeEditor(project, type, rerender, go) {
  const name = h('input', { type: 'text', value: type.name });
  name.addEventListener('change', () => { type.name = name.value.trim() || 'Sans nom'; markDirty(); rerender(); });
  const layout = select([{ value: 'tree', label: 'Arbre (généalogie, hiérarchie)' }, { value: 'network', label: 'Réseau libre' }], type.layout);
  layout.addEventListener('change', () => { type.layout = layout.value; markDirty(); rerender(); });

  const kinds = type.kinds.map((k, i) => {
    const label = h('input', { type: 'text', value: k.label, placeholder: 'ex. parent de' });
    const rev = h('input', { type: 'text', value: k.reverseLabel || '', placeholder: 'ex. enfant de', disabled: !!k.symmetric });
    const sym = h('input', { type: 'checkbox', checked: !!k.symmetric });
    const struct = h('input', { type: 'checkbox', checked: !!k.structural, disabled: !!k.symmetric });
    label.addEventListener('change', () => { k.label = label.value.trim() || 'lié à'; if (k.symmetric) k.reverseLabel = k.label; markDirty(); rerender(); });
    rev.addEventListener('change', () => { k.reverseLabel = rev.value.trim(); markDirty(); rerender(); });
    sym.addEventListener('change', () => { k.symmetric = sym.checked; if (k.symmetric) { k.reverseLabel = k.label; k.structural = false; } markDirty(); rerender(); });
    struct.addEventListener('change', () => { k.structural = struct.checked; markDirty(); rerender(); });
    const used = project.relations.filter((r) => r.kindId === k.id).length;
    return h('div', { class: 'kind-row', style: { '--c': kindColor(i) } },
      h('div', { class: 'row' }, h('span', { class: 'legend-line', style: { '--c': kindColor(i) } }), label,
        h('button', {
          class: 'icon-btn',
          title: 'Supprimer ce type de lien',
          onclick: () => {
            const doIt = () => {
              type.kinds = type.kinds.filter((x) => x !== k);
              project.relations = project.relations.filter((r) => r.kindId !== k.id);
              markDirty();
              rerender();
            };
            if (used) confirmDialog(`Ce lien est utilisé par ${used} relation(s), qui seront supprimées.`, doIt);
            else doIt();
          },
        }, '✕')),
      rev,
      h('label', { class: 'check small' }, sym, 'Réciproque (même sens dans les deux directions)'),
      h('label', { class: 'check small' }, struct, 'Hiérarchique (le premier est placé au-dessus)'));
  });

  return h('div', { class: 'card stack' },
    h('h3', {}, 'Réglages de l\'onglet'),
    name,
    layout,
    h('h3', {}, 'Types de liens'),
    kinds,
    h('button', {
      class: 'btn small',
      onclick: () => { type.kinds.push({ id: uid('k'), label: 'nouveau lien', reverseLabel: '', symmetric: false, structural: false }); markDirty(); rerender(); },
    }, '+ Type de lien'),
    h('button', {
      class: 'btn danger ghost small',
      onclick: () => confirmDialog(`Supprimer l'onglet « ${type.name} » et toutes ses relations ?`, () => {
        project.relationTypes = project.relationTypes.filter((t) => t !== type);
        project.relations = project.relations.filter((r) => r.typeId !== type.id);
        markDirty();
        go(`#/p/${project.id}/relations`);
      }),
    }, 'Supprimer l\'onglet'));
}

function relationsTable(project, type, rels, rerender) {
  const owner = isOwner();
  const head = h('div', { class: 'section-head' },
    h('h2', {}, `Relations (${rels.length})`),
    owner ? h('button', {
      class: 'btn small primary',
      onclick: () => {
        if (!project.characters.length) { toast('Crée d\'abord des personnages.', 'error'); return; }
        openRelationModal(project, { typeId: type.id }, rerender);
      },
    }, '+ Relation') : null);
  if (!rels.length) return h('section', { class: 'card section' }, head);

  const sorted = rels.slice().sort((a, b) => {
    const an = (charById(project, a.from) || {}).name || '';
    const bn = (charById(project, b.from) || {}).name || '';
    return an.localeCompare(bn, 'fr');
  });
  return h('section', { class: 'card section' }, head,
    h('table', { class: 'table' },
      h('tbody', {}, sorted.map((r) => {
        const a = charById(project, r.from);
        const b = charById(project, r.to);
        const k = type.kinds.find((x) => x.id === r.kindId);
        return h('tr', {},
          h('td', {}, a ? h('a', { href: `#/p/${project.id}/character/${a.id}` }, a.name) : '?'),
          h('td', { class: 'muted' }, k ? k.label : '?'),
          h('td', {}, b ? h('a', { href: `#/p/${project.id}/character/${b.id}` }, b.name) : '?'),
          h('td', { class: 'muted small' }, r.start || r.end ? `${r.start || '?'}–${r.end || ''}` : ''),
          h('td', { class: 'muted small' }, r.note || '', r.secret ? ' 🔒' : ''),
          owner ? h('td', { class: 'row-actions' },
            h('button', { class: 'icon-btn', title: 'Modifier', onclick: () => openRelationModal(project, { relation: r }, rerender) }, '✎'),
            h('button', { class: 'icon-btn', title: 'Supprimer', onclick: () => { project.relations = project.relations.filter((x) => x !== r); markDirty(); rerender(); } }, '✕')) : null);
      }))));
}

// Disposition en arbre : niveaux, ordre par barycentre, puis composantes rangées en lignes.
function treePositions(ids, rels, kinds, level, nameOf) {
  const W = 170;
  const HGAP = 165;
  const parents = {};
  const children = {};
  const partners = {};
  for (const id of ids) { parents[id] = []; children[id] = []; partners[id] = []; }
  const dsu = Object.fromEntries(ids.map((id) => [id, id]));
  const find = (x) => (dsu[x] === x ? x : (dsu[x] = find(dsu[x])));
  for (const r of rels) {
    const k = kinds[r.kindId];
    if (!k || !(r.from in parents) || !(r.to in parents)) continue;
    dsu[find(r.from)] = find(r.to);
    if (k.symmetric) { partners[r.from].push(r.to); partners[r.to].push(r.from); }
    else if (k.structural) { parents[r.to].push(r.from); children[r.from].push(r.to); }
    else { partners[r.from].push(r.to); partners[r.to].push(r.from); }
  }
  const comps = {};
  for (const id of ids) (comps[find(id)] = comps[find(id)] || []).push(id);

  const avg = (list, x) => list.reduce((a, b) => a + x[b], 0) / list.length;
  const blocks = Object.values(comps).map((members) => {
    const byLevel = {};
    for (const id of members) (byLevel[level[id]] = byLevel[level[id]] || []).push(id);
    const levels = Object.keys(byLevel).map(Number).sort((a, b) => a - b);
    for (const L of levels) byLevel[L].sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'fr'));
    const x = {};
    const place = (L) => byLevel[L].forEach((id, i) => { x[id] = (i - (byLevel[L].length - 1) / 2) * W; });
    levels.forEach(place);
    const sortBy = (L, keyFn) => {
      const key = {};
      for (const id of byLevel[L]) key[id] = keyFn(id);
      byLevel[L].sort((a, b) => key[a] - key[b]);
      // Garde les partenaires côte à côte.
      const out = [];
      const done = new Set();
      for (const id of byLevel[L]) {
        if (done.has(id)) continue;
        out.push(id); done.add(id);
        for (const p of partners[id]) if (level[p] === L && !done.has(p) && byLevel[L].includes(p)) { out.push(p); done.add(p); }
      }
      byLevel[L] = out;
      place(L);
    };
    for (let pass = 0; pass < 4; pass++) {
      for (const L of levels) {
        sortBy(L, (id) => {
          if (parents[id].length) return avg(parents[id], x);
          const ps = partners[id].filter((p) => level[p] === L && parents[p].length);
          if (ps.length) return avg(ps, x) + 0.1;
          if (children[id].length) return avg(children[id], x);
          return x[id];
        });
      }
      for (const L of [...levels].reverse()) {
        sortBy(L, (id) => (children[id].length ? avg(children[id], x) : x[id]));
      }
    }
    const xs = members.map((id) => x[id]);
    const minX = Math.min(...xs);
    const width = Math.max(...xs) - minX + W;
    const minL = levels[0];
    return { members, x, minX, width, depth: levels[levels.length - 1] - minL + 1, minL };
  }).sort((a, b) => b.members.length - a.members.length);

  const total = blocks.reduce((a, b) => a + b.width, 0);
  const rowWidth = Math.max(W * 4, Math.min(total, Math.sqrt(total * HGAP * 6) * 1.7));
  const pos = {};
  let cx = 0;
  let cy = 0;
  let rowDepth = 0;
  for (const b of blocks) {
    if (cx > 0 && cx + b.width > rowWidth) { cx = 0; cy += rowDepth * HGAP + HGAP * 0.6; rowDepth = 0; }
    for (const id of b.members) pos[id] = { x: cx + (b.x[id] - b.minX), y: cy + (level[id] - b.minL) * HGAP };
    cx += b.width + W * 0.4;
    rowDepth = Math.max(rowDepth, b.depth);
  }
  return pos;
}
