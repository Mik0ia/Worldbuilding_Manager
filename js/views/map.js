// Carte du monde : pins et zones datés, filtrés par année.
import {
  h, field, select, modal, confirmDialog, numOrEmpty, toast, emptyState,
} from '../ui.js';
import {
  isOwner, uid, markDirty, state, charById, visibleCharacters,
} from '../store.js';

// Doit correspondre au générateur de images/world.svg.
const W = 3600;
const H = 1450;
const LAT_TOP = 85;
const LAT_BOTTOM = -60;
const SVGNS = 'http://www.w3.org/2000/svg';

export const PIN_CATEGORIES = {
  frappe: { label: 'Frappe nucléaire', color: '#f6ad55' },
  kaiju: { label: 'Kaiju', color: '#f56565' },
  hga: { label: 'HGA', color: '#4fd1c5' },
  ville: { label: 'Ville', color: '#e2e8f0' },
  evenement: { label: 'Événement', color: '#b794f4' },
  autre: { label: 'Autre', color: '#a0aec0' },
};

export const ZONE_KINDS = {
  detruite: { label: 'Zone détruite', color: '#f56565' },
  evacuee: { label: 'Zone évacuée', color: '#ed8936' },
  contaminee: { label: 'Zone contaminée', color: '#ecc94b' },
  peuplee: { label: 'Zone peuplée / protégée', color: '#48bb78' },
  militaire: { label: 'Zone militaire', color: '#4299e1' },
  trajet: { label: 'Trajet', color: '#b794f4' },
  autre: { label: 'Autre', color: '#a0aec0' },
};

const px = (lon) => ((lon + 180) / 360) * W;
const py = (lat) => ((LAT_TOP - lat) / (LAT_TOP - LAT_BOTTOM)) * H;
const lonOf = (x) => (x / W) * 360 - 180;
const latOf = (y) => LAT_TOP - (y / H) * (LAT_TOP - LAT_BOTTOM);
const round2 = (v) => Math.round(v * 100) / 100;

function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) el.setAttribute(k, v);
  for (const c of children.flat()) if (c !== null && c !== undefined) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}

export function mapData(project) {
  project.map = project.map || { pins: [], zones: [] };
  project.map.pins = project.map.pins || [];
  project.map.zones = project.map.zones || [];
  return project.map;
}

function activeAt(item, year) {
  if (item.start && year < item.start) return false;
  if (item.end && year > item.end) return false;
  return true;
}

function period(item) {
  if (!item.start && !item.end) return 'toujours';
  if (item.start && !item.end) return `depuis ${item.start}`;
  if (!item.start) return `jusqu'en ${item.end}`;
  return item.start === item.end ? String(item.start) : `${item.start}–${item.end}`;
}

// Vue conservée entre deux rendus (zoom, position, options).
const view = { projectId: null, s: null, tx: 0, ty: 0, showAll: false, selected: null };

export function renderMap(root, ctx) {
  const { project, params } = ctx;
  const data = mapData(project);
  const owner = isOwner();
  if (view.projectId !== project.id) Object.assign(view, { projectId: project.id, s: null, showAll: false, selected: null });

  let year = Number(params[0]) || project.referenceYear;
  const focusId = params[1] || null;
  if (focusId) view.selected = focusId;

  let mode = null; // null | 'pin' | 'move' | 'zone'
  let draft = [];   // sommets de la zone en cours de tracé

  // ---------- En-tête et année ----------
  const yearInput = h('input', { type: 'number', class: 'year-input big', value: year });
  const range = h('input', { type: 'range', class: 'year-range', min: 1940, max: project.referenceYear + 5, value: year });
  const showAll = h('input', { type: 'checkbox', checked: view.showAll });
  const stepBtn = (dlt) => h('button', { class: 'btn small ghost', onclick: () => setYear(year + dlt) }, dlt > 0 ? `+${dlt}` : String(dlt));
  yearInput.addEventListener('change', () => setYear(Number(yearInput.value)));
  range.addEventListener('input', () => setYear(Number(range.value)));
  showAll.addEventListener('change', () => { view.showAll = showAll.checked; draw(); renderSide(); });

  const controls = h('div', { class: 'card year-controls' },
    h('div', { class: 'row wrap' },
      stepBtn(-10), stepBtn(-1), yearInput, stepBtn(1), stepBtn(10),
      h('button', { class: 'btn small', onclick: () => setYear(project.referenceYear) }, `Année de référence (${project.referenceYear})`),
      h('label', { class: 'check small' }, showAll, 'Ignorer les dates (tout afficher)'),
      h('a', { class: 'btn small ghost', href: `#/p/${project.id}/timeline/${year}`, id: 'map-to-timeline' }, 'Voir dans la chronologie')),
    range);

  // ---------- Carte ----------
  const img = h('img', { src: 'images/world.svg', alt: 'Carte du monde', draggable: 'false', class: 'map-img' });
  const overlay = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'map-overlay' });
  const stage = h('div', { class: 'map-stage', style: { width: `${W}px`, height: `${H}px` } }, img, overlay);
  const banner = h('div', { class: 'map-banner hidden' });
  const coords = h('div', { class: 'map-coords' });
  const zoomBtns = h('div', { class: 'map-zoom' },
    h('button', { class: 'icon-btn', title: 'Zoom avant', onclick: () => zoomBy(1.6) }, '+'),
    h('button', { class: 'icon-btn', title: 'Zoom arrière', onclick: () => zoomBy(1 / 1.6) }, '−'),
    h('button', { class: 'icon-btn', title: 'Vue d\'ensemble', onclick: () => { fit(); apply(); } }, '⤢'));
  const viewport = h('div', { class: 'map-viewport' }, stage, banner, coords, zoomBtns);

  const side = h('aside', { class: 'side stack' });
  root.append(
    h('div', { class: 'page-head' }, h('h1', {}, 'Carte du monde')),
    controls,
    h('div', { class: 'map-layout' }, h('div', { class: 'card map-card' }, viewport), side),
  );

  // ---------- Zoom et déplacement ----------
  const minScale = () => viewport.clientWidth / W;
  function fit() {
    view.s = minScale();
    view.tx = 0;
    view.ty = (viewport.clientHeight - H * view.s) / 2;
  }
  function clampView() {
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    const w = W * view.s;
    const hh = H * view.s;
    view.tx = w <= vw ? (vw - w) / 2 : Math.min(0, Math.max(vw - w, view.tx));
    view.ty = hh <= vh ? (vh - hh) / 2 : Math.min(0, Math.max(vh - hh, view.ty));
  }
  let frame = null;
  function apply() {
    clampView();
    stage.style.transform = `translate(${view.tx}px, ${view.ty}px) scale(${view.s})`;
    if (!frame) frame = requestAnimationFrame(() => { frame = null; draw(); });
  }
  function zoomAt(mx, my, factor) {
    const ns = Math.min(minScale() * 30, Math.max(minScale(), view.s * factor));
    view.tx = mx - (mx - view.tx) * (ns / view.s);
    view.ty = my - (my - view.ty) * (ns / view.s);
    view.s = ns;
    apply();
  }
  function zoomBy(f) { zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, f); }
  function centerOn(lat, lon, zoomFactor) {
    view.s = Math.max(view.s, minScale() * zoomFactor);
    view.tx = viewport.clientWidth / 2 - px(lon) * view.s;
    view.ty = viewport.clientHeight / 2 - py(lat) * view.s;
    apply();
  }

  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = viewport.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });

  let drag = null;
  viewport.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.map-zoom')) return;
    drag = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false };
    viewport.setPointerCapture(e.pointerId);
  });
  viewport.addEventListener('pointermove', (e) => {
    const r = viewport.getBoundingClientRect();
    const mx = (e.clientX - r.left - view.tx) / view.s;
    const my = (e.clientY - r.top - view.ty) / view.s;
    if (mx >= 0 && mx <= W && my >= 0 && my <= H) coords.textContent = `${round2(latOf(my))}°, ${round2(lonOf(mx))}°`;
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (drag.moved) { view.tx = drag.tx + dx; view.ty = drag.ty + dy; apply(); }
  });
  viewport.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const wasDrag = drag.moved;
    drag = null;
    if (wasDrag) return;
    const r = viewport.getBoundingClientRect();
    const mx = (e.clientX - r.left - view.tx) / view.s;
    const my = (e.clientY - r.top - view.ty) / view.s;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const item = hit && hit.closest && hit.closest('[data-id]');
    handleClick(mx, my, item ? item.getAttribute('data-id') : null);
  });

  // ---------- Dessin ----------
  function visible(item) {
    if (item.secret && !state.showSecrets) return false;
    return view.showAll || activeAt(item, year);
  }

  function draw() {
    const k = 1 / view.s;
    const nodes = [];
    for (const z of data.zones) {
      if (!visible(z) || !z.points || z.points.length < 2) continue;
      const kind = ZONE_KINDS[z.kind] || ZONE_KINDS.autre;
      const pts = z.points.map(([la, lo]) => `${px(lo)},${py(la)}`).join(' ');
      const sel = view.selected === z.id;
      const isLine = z.shape === 'line' || z.kind === 'trajet';
      const shape = isLine
        ? s('polyline', { points: pts, fill: 'none', stroke: kind.color, 'stroke-width': (sel ? 5 : 3.5) * k, 'stroke-dasharray': `${10 * k} ${7 * k}`, 'stroke-linecap': 'round', 'data-id': z.id, class: 'map-shape' })
        : s('polygon', { points: pts, fill: kind.color, 'fill-opacity': sel ? 0.4 : 0.24, stroke: kind.color, 'stroke-width': (sel ? 3 : 1.8) * k, 'stroke-linejoin': 'round', 'data-id': z.id, class: 'map-shape' });
      shape.appendChild(s('title', {}, `${z.name} (${period(z)})`));
      nodes.push(shape);
      const [cx, cy] = isLine
        ? [px(z.points[Math.floor(z.points.length / 2)][1]), py(z.points[Math.floor(z.points.length / 2)][0])]
        : [z.points.reduce((a, p) => a + px(p[1]), 0) / z.points.length, z.points.reduce((a, p) => a + py(p[0]), 0) / z.points.length];
      // Les noms des zones n'apparaissent qu'en zoomant (ou si la zone est sélectionnée), pour éviter les chevauchements.
      if (sel || view.s >= minScale() * 3) {
        nodes.push(s('text', { x: cx, y: cy, class: 'map-zone-label', 'font-size': 12 * k, 'stroke-width': 3 * k, 'text-anchor': 'middle', 'data-id': z.id }, z.name));
      }
    }
    for (const p of data.pins) {
      if (!visible(p)) continue;
      const cat = PIN_CATEGORIES[p.category] || PIN_CATEGORIES.autre;
      const sel = view.selected === p.id;
      const x = px(p.lon);
      const y = py(p.lat);
      const g = s('g', { 'data-id': p.id, class: 'map-pin' },
        s('circle', { cx: x, cy: y, r: (sel ? 9 : 7) * k, fill: cat.color, stroke: '#0b1019', 'stroke-width': 2.5 * k }),
        s('text', { x: x + 11 * k, y: y + 4.5 * k, class: 'map-pin-label', 'font-size': 13 * k, 'stroke-width': 3 * k }, p.name),
        s('title', {}, `${p.name} (${period(p)})`));
      nodes.push(g);
    }
    if (draft.length) {
      const pts = draft.map(([la, lo]) => `${px(lo)},${py(la)}`).join(' ');
      nodes.push(s('polyline', { points: pts, fill: 'none', stroke: '#fff', 'stroke-width': 2.5 * k, 'stroke-dasharray': `${6 * k} ${5 * k}` }));
      for (const [la, lo] of draft) nodes.push(s('circle', { cx: px(lo), cy: py(la), r: 5 * k, fill: '#fff' }));
    }
    overlay.replaceChildren(...nodes);
  }

  // ---------- Interactions ----------
  function setMode(m, text) {
    mode = m;
    viewport.classList.toggle('placing', !!m);
    banner.classList.toggle('hidden', !m);
    banner.textContent = text || '';
    renderSide();
  }

  function handleClick(mx, my, id) {
    const lat = round2(latOf(my));
    const lon = round2(lonOf(mx));
    if (mode === 'pin') {
      setMode(null);
      openPinModal({ id: uid('pin'), name: '', lat, lon, start: year, category: 'evenement' }, true);
      return;
    }
    if (mode === 'move') {
      const p = data.pins.find((x) => x.id === view.selected);
      if (p) { p.lat = lat; p.lon = lon; markDirty(); }
      setMode(null);
      draw();
      return;
    }
    if (mode === 'zone') {
      draft.push([lat, lon]);
      banner.textContent = `Tracé : ${draft.length} point(s). Continue de cliquer, puis termine dans le panneau.`;
      draw();
      renderSide();
      return;
    }
    view.selected = id;
    draw();
    renderSide();
  }

  function finishZone(shape) {
    if (draft.length < (shape === 'line' ? 2 : 3)) { toast(shape === 'line' ? 'Il faut au moins 2 points.' : 'Il faut au moins 3 points.', 'error'); return; }
    const pts = draft;
    draft = [];
    setMode(null);
    const editing = view.redrawId && data.zones.find((z) => z.id === view.redrawId);
    view.redrawId = null;
    if (editing) {
      editing.points = pts;
      editing.shape = shape;
      markDirty();
      draw();
      renderSide();
      return;
    }
    openZoneModal({ id: uid('zone'), name: '', kind: shape === 'line' ? 'trajet' : 'detruite', shape, points: pts, start: year }, true);
  }

  function linkedSelect(value) {
    const chars = visibleCharacters(project).slice().sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return select([{ value: '', label: '— aucune —' }, ...chars.map((c) => ({ value: c.id, label: c.name }))], value || '');
  }

  function openPinModal(p, isNew) {
    const name = h('input', { type: 'text', value: p.name || '' });
    const cat = select(Object.entries(PIN_CATEGORIES).map(([value, c]) => ({ value, label: c.label })), p.category || 'autre');
    const lat = h('input', { type: 'number', step: '0.01', value: p.lat });
    const lon = h('input', { type: 'number', step: '0.01', value: p.lon });
    const start = h('input', { type: 'number', value: p.start ?? '', placeholder: 'Toujours' });
    const end = h('input', { type: 'number', value: p.end ?? '', placeholder: 'Toujours' });
    const desc = h('textarea', { rows: 3 }, p.description || '');
    const linked = linkedSelect(p.linkedId);
    const secret = h('input', { type: 'checkbox', checked: !!p.secret });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, isNew ? 'Ajouter' : 'Modifier');
    const form = h('form', { class: 'stack' },
      h('div', { class: 'row' }, field('Nom', name), field('Catégorie', cat)),
      h('div', { class: 'row' }, field('Latitude', lat), field('Longitude', lon)),
      h('div', { class: 'row' }, field('Depuis (année)', start), field('Jusqu\'à (année)', end)),
      field('Description', desc),
      field('Fiche liée', linked, 'Le pin apparaîtra sur cette fiche, avec un lien vers la carte.'),
      h('label', { class: 'check' }, secret, 'Secret'),
      h('div', { class: 'row end' }, btn));
    const close = modal(isNew ? 'Nouveau pin' : 'Modifier le pin', form, { wide: true });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const la = Number(lat.value);
      const lo = Number(lon.value);
      if (!name.value.trim()) { toast('Donne un nom au pin.', 'error'); return; }
      if (!Number.isFinite(la) || !Number.isFinite(lo) || la > LAT_TOP || la < LAT_BOTTOM || lo < -180 || lo > 180) {
        toast(`Coordonnées invalides (latitude entre ${LAT_BOTTOM} et ${LAT_TOP}, longitude entre -180 et 180).`, 'error');
        return;
      }
      Object.assign(p, {
        name: name.value.trim(), category: cat.value, lat: la, lon: lo,
        start: numOrEmpty(start.value), end: numOrEmpty(end.value),
        description: desc.value.trim() || undefined, linkedId: linked.value || undefined, secret: secret.checked || undefined,
      });
      if (isNew) data.pins.push(p);
      view.selected = p.id;
      markDirty();
      close();
      draw();
      renderSide();
    });
  }

  function openZoneModal(z, isNew) {
    const name = h('input', { type: 'text', value: z.name || '' });
    const kind = select(Object.entries(ZONE_KINDS).map(([value, c]) => ({ value, label: c.label })), z.kind || 'autre');
    const shape = select([{ value: 'polygon', label: 'Zone (surface)' }, { value: 'line', label: 'Trajet (ligne)' }], z.shape || 'polygon');
    const start = h('input', { type: 'number', value: z.start ?? '', placeholder: 'Toujours' });
    const end = h('input', { type: 'number', value: z.end ?? '', placeholder: 'Toujours' });
    const desc = h('textarea', { rows: 3 }, z.description || '');
    const linked = linkedSelect(z.linkedId);
    const secret = h('input', { type: 'checkbox', checked: !!z.secret });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, isNew ? 'Ajouter' : 'Modifier');
    const form = h('form', { class: 'stack' },
      h('div', { class: 'row' }, field('Nom', name), field('Type', kind), field('Forme', shape)),
      h('div', { class: 'row' }, field('Depuis (année)', start), field('Jusqu\'à (année)', end)),
      field('Description', desc),
      field('Fiche liée', linked),
      h('label', { class: 'check' }, secret, 'Secret'),
      h('div', { class: 'row end' }, btn));
    const close = modal(isNew ? 'Nouvelle zone' : 'Modifier la zone', form, { wide: true });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!name.value.trim()) { toast('Donne un nom à la zone.', 'error'); return; }
      Object.assign(z, {
        name: name.value.trim(), kind: kind.value, shape: shape.value,
        start: numOrEmpty(start.value), end: numOrEmpty(end.value),
        description: desc.value.trim() || undefined, linkedId: linked.value || undefined, secret: secret.checked || undefined,
      });
      if (isNew) data.zones.push(z);
      view.selected = z.id;
      markDirty();
      close();
      draw();
      renderSide();
    });
  }

  // ---------- Panneau latéral ----------
  function itemById(id) {
    return data.pins.find((p) => p.id === id) || data.zones.find((z) => z.id === id) || null;
  }

  function renderSide() {
    const blocks = [];
    if (owner) {
      if (mode === 'zone') {
        blocks.push(h('div', { class: 'card stack' },
          h('h3', {}, 'Tracé en cours'),
          h('p', { class: 'small muted' }, `${draft.length} point(s). Clique sur la carte pour ajouter des points.`),
          h('button', { class: 'btn primary small', onclick: () => finishZone('polygon') }, 'Terminer en zone'),
          h('button', { class: 'btn small', onclick: () => finishZone('line') }, 'Terminer en trajet'),
          h('button', { class: 'btn small ghost', onclick: () => { draft.pop(); draw(); renderSide(); } }, 'Retirer le dernier point'),
          h('button', { class: 'btn small ghost', onclick: () => { draft = []; view.redrawId = null; setMode(null); draw(); } }, 'Annuler')));
      } else if (mode) {
        blocks.push(h('div', { class: 'card stack' },
          h('p', { class: 'small' }, mode === 'pin' ? 'Clique sur la carte pour placer le pin.' : 'Clique sur le nouvel emplacement du pin.'),
          h('button', { class: 'btn small ghost', onclick: () => setMode(null) }, 'Annuler')));
      } else {
        blocks.push(h('div', { class: 'card stack' },
          h('h3', {}, 'Ajouter'),
          h('button', { class: 'btn small primary', onclick: () => setMode('pin', 'Clique sur la carte pour placer le pin.') }, '+ Pin'),
          h('button', {
            class: 'btn small',
            onclick: () => openPinModal({ id: uid('pin'), name: '', lat: 0, lon: 0, start: year, category: 'evenement' }, true),
          }, '+ Pin par coordonnées'),
          h('button', { class: 'btn small', onclick: () => { draft = []; setMode('zone', 'Clique sur la carte pour tracer la zone, point par point.'); } }, '+ Zone ou trajet')));
      }
    }

    const sel = view.selected && itemById(view.selected);
    if (sel) {
      const isPin = data.pins.includes(sel);
      const meta = isPin ? (PIN_CATEGORIES[sel.category] || PIN_CATEGORIES.autre) : (ZONE_KINDS[sel.kind] || ZONE_KINDS.autre);
      const linked = sel.linkedId && charById(project, sel.linkedId);
      blocks.push(h('div', { class: 'card stack' },
        h('div', { class: 'row' }, h('span', { class: 'legend-dot', style: { '--c': meta.color } }), h('strong', {}, sel.name), sel.secret ? h('span', { class: 'secret-tag' }, '🔒') : null),
        h('div', { class: 'small muted' }, `${meta.label} · ${period(sel)}`),
        isPin ? h('div', { class: 'small muted' }, `${sel.lat}°, ${sel.lon}°`) : null,
        sel.description ? h('div', { class: 'prose small' }, sel.description) : null,
        linked ? h('a', { href: `#/p/${project.id}/character/${linked.id}` }, `Fiche : ${linked.name} →`) : null,
        owner ? h('div', { class: 'row wrap' },
          h('button', { class: 'btn small', onclick: () => (isPin ? openPinModal(sel, false) : openZoneModal(sel, false)) }, 'Modifier'),
          isPin
            ? h('button', { class: 'btn small', onclick: () => setMode('move', 'Clique sur le nouvel emplacement du pin.') }, 'Déplacer')
            : h('button', { class: 'btn small', onclick: () => { draft = []; view.redrawId = sel.id; setMode('zone', 'Redessine la zone, point par point.'); } }, 'Redessiner'),
          h('button', {
            class: 'btn small danger ghost',
            onclick: () => confirmDialog(`Supprimer « ${sel.name} » de la carte ?`, () => {
              if (isPin) data.pins = data.pins.filter((x) => x !== sel); else data.zones = data.zones.filter((x) => x !== sel);
              view.selected = null;
              markDirty();
              draw();
              renderSide();
            }),
          }, 'Supprimer')) : null));
    }

    const pins = data.pins.filter(visible).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    const zones = data.zones.filter(visible).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    const entry = (item, color) => h('button', {
      class: `map-list-item${view.selected === item.id ? ' on' : ''}`,
      onclick: () => {
        view.selected = item.id;
        if (item.lat !== undefined) centerOn(item.lat, item.lon, 14);
        else if (item.points && item.points.length) {
          const la = item.points.reduce((a, p) => a + p[0], 0) / item.points.length;
          const lo = item.points.reduce((a, p) => a + p[1], 0) / item.points.length;
          centerOn(la, lo, 2);
        }
        draw();
        renderSide();
      },
    }, h('span', { class: 'legend-dot', style: { '--c': color } }), item.name);
    blocks.push(h('div', { class: 'card stack' },
      h('h3', {}, view.showAll ? 'Tous les éléments' : `En ${year}`),
      zones.length ? h('div', { class: 'map-list' }, zones.map((z) => entry(z, (ZONE_KINDS[z.kind] || ZONE_KINDS.autre).color))) : null,
      pins.length ? h('div', { class: 'map-list' }, pins.map((p) => entry(p, (PIN_CATEGORIES[p.category] || PIN_CATEGORIES.autre).color))) : null,
      !zones.length && !pins.length ? h('p', { class: 'muted small' }, 'Rien sur la carte à cette date.') : null));

    blocks.push(h('div', { class: 'card stack' },
      h('h3', {}, 'Légende'),
      h('div', { class: 'legend' },
        Object.values(ZONE_KINDS).map((k) => h('div', { class: 'legend-item' }, h('span', { class: 'legend-swatch', style: { '--c': k.color } }), k.label)),
        Object.values(PIN_CATEGORIES).map((c) => h('div', { class: 'legend-item' }, h('span', { class: 'legend-dot', style: { '--c': c.color } }), c.label)))));

    side.replaceChildren(...blocks);
  }

  function setYear(y) {
    if (!Number.isFinite(y)) return;
    year = Math.round(y);
    yearInput.value = year;
    range.value = year;
    const link = document.getElementById('map-to-timeline');
    if (link) link.setAttribute('href', `#/p/${project.id}/timeline/${year}`);
    history.replaceState(null, '', `#/p/${project.id}/map/${year}`);
    draw();
    renderSide();
  }

  // Premier affichage
  requestAnimationFrame(() => {
    if (!view.s) fit();
    apply();
    renderSide();
    if (focusId) {
      const it = itemById(focusId);
      if (it && it.lat !== undefined) centerOn(it.lat, it.lon, 14);
      else if (it && it.points) {
        const la = it.points.reduce((a, p) => a + p[0], 0) / it.points.length;
        const lo = it.points.reduce((a, p) => a + p[1], 0) / it.points.length;
        centerOn(la, lo, 2.5);
      }
      history.replaceState(null, '', `#/p/${project.id}/map/${year}`);
    }
  });
  if (!data.pins.length && !data.zones.length && !owner) side.appendChild(emptyState('La carte est encore vide.'));
}

// Éléments de la carte liés à une fiche (pour l'afficher sur la fiche).
export function mapItemsFor(project, charId) {
  const data = mapData(project);
  return [...data.pins, ...data.zones].filter((it) => it.linkedId === charId && (state.showSecrets || !it.secret));
}

