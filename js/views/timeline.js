// Chronologie : frise des vies, curseur d'année et événements.
import {
  h, field, modal, confirmDialog, numOrEmpty, toast, badge, emptyState,
} from '../ui.js';
import {
  isOwner, uid, markDirty, visibleCharacters, classById, statusAt, eventIsVisible, charById,
} from '../store.js';

const SVGNS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) el.setAttribute(k, v);
  for (const c of children.flat()) if (c !== null && c !== undefined) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}

export function renderTimeline(root, ctx) {
  const { project, params, rerender } = ctx;
  const chars = visibleCharacters(project).filter((c) => c.birth.y);
  const events = project.events.filter(eventIsVisible).sort((a, b) => a.year - b.year || (a.endYear || a.year) - (b.endYear || b.year));

  const years = [project.referenceYear];
  for (const c of chars) { years.push(Number(c.birth.y)); if (c.death.y) years.push(Number(c.death.y)); }
  for (const e of events) { years.push(Number(e.year)); if (e.endYear) years.push(Number(e.endYear)); }
  const minYear = Math.floor((Math.min(...years) - 2) / 10) * 10;
  const maxYear = Math.max(...years) + 3;

  let year = Number(params[0]) || project.referenceYear;
  year = Math.min(Math.max(year, minYear), maxYear);

  // ---------- Contrôles ----------
  const yearInput = h('input', { type: 'number', class: 'year-input big', value: year, min: minYear, max: maxYear });
  const range = h('input', { type: 'range', class: 'year-range', min: minYear, max: maxYear, value: year });
  const step = (d) => h('button', { class: 'btn small ghost', onclick: () => setYear(year + d) }, d > 0 ? `+${d}` : String(d));
  const controls = h('div', { class: 'card year-controls' },
    h('div', { class: 'row wrap' },
      step(-10), step(-1), yearInput, step(1), step(10),
      h('button', { class: 'btn small', onclick: () => setYear(project.referenceYear) }, `Année de référence (${project.referenceYear})`),
      h('button', { class: 'btn small ghost', onclick: () => { location.hash = `#/p/${project.id}/map/${year}`; } }, 'Voir la carte à cette date')),
    range);
  yearInput.addEventListener('change', () => setYear(Number(yearInput.value)));
  range.addEventListener('input', () => setYear(Number(range.value)));

  // ---------- Frise ----------
  const PX = 14;
  const LEFT = 12;
  const ROW = 24;
  const TOP = 52;
  const sorted = chars.slice().sort((a, b) => a.birth.y - b.birth.y || a.name.localeCompare(b.name, 'fr'));
  const width = LEFT + (maxYear - minYear) * PX + 20;
  const height = TOP + sorted.length * ROW + 10;
  const xOf = (y) => LEFT + (y - minYear) * PX;

  const svg = s('svg', { width, height, class: 'lifelines' });
  // Graduations
  for (let y = minYear; y <= maxYear; y++) {
    const major = y % 10 === 0;
    const minor = y % 5 === 0;
    if (!major && !minor) continue;
    svg.appendChild(s('line', { x1: xOf(y), x2: xOf(y), y1: 18, y2: height, class: major ? 'tick major' : 'tick' }));
    if (major) svg.appendChild(s('text', { x: xOf(y), y: 13, class: 'tick-label', 'text-anchor': 'middle' }, String(y)));
  }
  // Événements
  for (const e of events) {
    const x = xOf(e.year);
    const title = s('title', {}, `${e.endYear ? `${e.year}–${e.endYear}` : e.year} : ${e.title}`);
    if (e.endYear && e.endYear > e.year) {
      svg.appendChild(s('rect', { x, y: 26, width: (e.endYear - e.year) * PX, height: 6, rx: 3, class: 'ev-period' }, title));
    } else {
      svg.appendChild(s('path', { d: `M ${x} 24 l 5 5 l -5 5 l -5 -5 z`, class: 'ev-point' }, title));
    }
  }
  // Vies
  sorted.forEach((c, i) => {
    const y0 = TOP + i * ROW;
    const cl = c.classIds.length ? classById(project, c.classIds[0]) : null;
    const color = cl ? cl.color : '#a0aec0';
    const end = c.death.y ? Number(c.death.y) : maxYear;
    svg.appendChild(s('rect', {
      x: xOf(Number(c.birth.y)), y: y0 + 6, width: Math.max((end - c.birth.y) * PX, 3), height: 11, rx: 5,
      fill: color, class: `life-bar${c.death.y ? '' : ' open'}`,
    }, s('title', {}, `${c.name} : ${c.birth.y}${c.death.y ? `–${c.death.y}` : ''}`)));
    if (c.death.y) svg.appendChild(s('text', { x: xOf(end) + 4, y: y0 + 16, class: 'life-death' }, '†'));
  });
  const cursor = s('line', { y1: 18, y2: height, class: 'cursor' });
  const cursorLabel = s('text', { y: 46, class: 'cursor-label', 'text-anchor': 'middle' });
  svg.append(cursor, cursorLabel);
  svg.addEventListener('click', (e) => {
    const rect = svg.getBoundingClientRect();
    const x = e.clientX - rect.left;
    if (x < LEFT) return;
    setYear(Math.round(minYear + (x - LEFT) / PX));
  });
  const names = h('div', { class: 'lifeline-names', style: { paddingTop: `${TOP}px` } },
    sorted.map((c) => h('a', { class: 'lifeline-name', href: `#/p/${project.id}/character/${c.id}`, title: c.name, style: { height: `${ROW}px` } }, c.name)));
  const scroller = h('div', { class: 'lifelines-scroll' }, svg);
  const lifelines = sorted.length
    ? h('div', { class: 'lifelines-wrap card' }, names, scroller)
    : h('div', { class: 'card' }, emptyState('Renseigne des années de naissance pour voir les vies sur la frise.'));

  // ---------- Panneau de l'année ----------
  const panel = h('div', { class: 'year-panel' });

  function renderPanel() {
    const evs = events.filter((e) => e.year === year || (e.endYear && e.year <= year && year <= e.endYear));
    const all = visibleCharacters(project);
    const births = all.filter((c) => Number(c.birth.y) === year);
    const deaths = all.filter((c) => Number(c.death.y) === year);
    const alive = [];
    const dead = [];
    let unborn = 0;
    let unknown = 0;
    for (const c of all) {
      const st = statusAt(c, year);
      if (st.status === 'alive' || st.status === 'dies') alive.push({ c, st });
      else if (st.status === 'dead') dead.push({ c, st });
      else if (st.status === 'unborn') unborn++;
      else unknown++;
    }
    alive.sort((a, b) => b.st.age - a.st.age);

    const charLink = (c) => h('a', { href: `#/p/${project.id}/character/${c.id}` }, c.name);
    panel.replaceChildren(
      h('div', { class: 'card section' },
        h('h2', {}, `En ${year}`, year === project.referenceYear ? h('span', { class: 'muted small' }, ' — année de référence') : null),
        evs.length ? h('ul', { class: 'event-list' }, evs.map((e) => h('li', {},
          h('span', { class: 'year-link' }, e.endYear ? `${e.year}–${e.endYear}` : String(e.year)),
          h('div', {}, h('strong', {}, e.title, e.secret ? ' 🔒' : ''),
            e.description ? h('div', { class: 'prose small' }, e.description) : null,
            e.characterIds.length ? h('div', { class: 'small muted' }, 'Avec : ',
              e.characterIds.map((id) => charById(project, id)).filter((c) => c && (!c.secret || visibleCharacters(project).includes(c)))
                .map((c, i) => [i ? ', ' : '', charLink(c)])) : null))))
          : h('p', { class: 'muted' }, 'Aucun événement cette année.'),
        births.length ? h('p', {}, h('strong', {}, 'Naissances : '), births.map((c, i) => [i ? ', ' : '', charLink(c)])) : null,
        deaths.length ? h('p', {}, h('strong', {}, 'Décès : '), deaths.map((c, i) => [i ? ', ' : '', charLink(c)])) : null),
      h('div', { class: 'card section' },
        h('h2', {}, `Personnages en vie (${alive.length})`, h('span', { class: 'muted small' }, ' — âge atteint dans l\'année')),
        alive.length ? h('table', { class: 'table' }, h('tbody', {}, alive.map(({ c, st }) => h('tr', {},
          h('td', {}, charLink(c)),
          h('td', {}, `${st.age} ans`, c.birth.approx ? ' (env.)' : ''),
          h('td', {}, st.status === 'dies' ? h('span', { class: 'danger-text' }, 'meurt cette année') : ''),
          h('td', {}, h('span', { class: 'badges' }, c.classIds.map((id) => classById(project, id)).filter(Boolean).map((cl) => badge(cl.name, cl.color))))))))
          : h('p', { class: 'muted' }, 'Personne.'),
        h('p', { class: 'muted small' },
          `${unborn} pas encore né(s)`, unknown ? ` · ${unknown} sans date de naissance` : ''),
        dead.length ? h('p', { class: 'small' }, h('strong', {}, 'Déjà décédés : '),
          dead.map(({ c, st }, i) => [i ? ', ' : '', charLink(c), h('span', { class: 'muted' }, ` († ${c.death.y}, ${st.age} ans)`)])) : null));
  }

  function setYear(y) {
    if (!Number.isFinite(y)) return;
    year = Math.min(Math.max(Math.round(y), minYear), maxYear);
    yearInput.value = year;
    range.value = year;
    cursor.setAttribute('x1', xOf(year));
    cursor.setAttribute('x2', xOf(year));
    cursorLabel.setAttribute('x', xOf(year));
    cursorLabel.textContent = String(year);
    history.replaceState(null, '', `#/p/${project.id}/timeline/${year}`);
    renderPanel();
  }

  root.append(
    h('div', { class: 'page-head' }, h('h1', {}, 'Chronologie'),
      isOwner() ? h('button', { class: 'btn primary', onclick: () => openEventModal(project, null, year, rerender) }, '+ Événement') : null),
    controls, lifelines, panel, eventsSection(project, events, rerender));
  setYear(year);
  // Centre la frise sur l'année choisie.
  requestAnimationFrame(() => { scroller.scrollLeft = Math.max(0, xOf(year) - scroller.clientWidth / 2); });
}

function eventsSection(project, events, rerender) {
  const owner = isOwner();
  return h('section', { class: 'card section' },
    h('div', { class: 'section-head' }, h('h2', {}, `Tous les événements (${events.length})`)),
    events.length ? h('table', { class: 'table' }, h('tbody', {}, events.map((e) => h('tr', {},
      h('td', { class: 'nowrap' }, h('a', { href: `#/p/${project.id}/timeline/${e.year}` }, e.endYear ? `${e.year}–${e.endYear}` : String(e.year))),
      h('td', {}, h('strong', {}, e.title), e.secret ? ' 🔒' : '', e.description ? h('div', { class: 'small muted' }, e.description) : null),
      owner ? h('td', { class: 'row-actions' },
        h('button', { class: 'icon-btn', title: 'Modifier', onclick: () => openEventModal(project, e, e.year, rerender) }, '✎'),
        h('button', {
          class: 'icon-btn',
          title: 'Supprimer',
          onclick: () => confirmDialog(`Supprimer l'événement « ${e.title} » ?`, () => {
            project.events = project.events.filter((x) => x !== e);
            markDirty();
            rerender();
          }),
        }, '✕')) : null)))) : h('p', { class: 'muted' }, 'Aucun événement.'));
}

function openEventModal(project, existing, defaultYear, rerender) {
  const e = existing || { id: uid('ev'), year: defaultYear, characterIds: [] };
  const year = h('input', { type: 'number', value: e.year ?? '' });
  const endYear = h('input', { type: 'number', value: e.endYear ?? '', placeholder: 'Facultatif' });
  const title = h('input', { type: 'text', value: e.title || '' });
  const description = h('textarea', { rows: 4 }, e.description || '');
  const secret = h('input', { type: 'checkbox', checked: !!e.secret });
  const selected = new Set(e.characterIds);
  const chars = visibleCharacters(project).slice().sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const charChips = h('div', { class: 'chips scroll' }, chars.map((c) => {
    const cb = h('input', { type: 'checkbox', checked: selected.has(c.id) });
    cb.addEventListener('change', () => { if (cb.checked) selected.add(c.id); else selected.delete(c.id); });
    return h('label', { class: 'chip-check' }, cb, c.name);
  }));
  const btn = h('button', { class: 'btn primary', type: 'submit' }, existing ? 'Modifier' : 'Ajouter');
  const form = h('form', { class: 'stack' },
    h('div', { class: 'row' }, field('Année', year), field('Jusqu\'à (période)', endYear)),
    field('Titre', title),
    field('Description', description),
    field('Personnages concernés', charChips),
    h('label', { class: 'check' }, secret, 'Secret'),
    h('div', { class: 'row end' }, btn));
  const close = modal(existing ? 'Modifier l\'événement' : 'Nouvel événement', form, { wide: true });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const y = numOrEmpty(year.value);
    if (!y || !title.value.trim()) { toast('L\'année et le titre sont obligatoires.', 'error'); return; }
    e.year = y;
    const ey = numOrEmpty(endYear.value);
    e.endYear = ey && ey > y ? ey : undefined;
    e.title = title.value.trim();
    e.description = description.value.trim() || undefined;
    e.secret = secret.checked || undefined;
    e.characterIds = [...selected];
    if (!existing) project.events.push(e);
    markDirty();
    close();
    rerender();
  });
}
