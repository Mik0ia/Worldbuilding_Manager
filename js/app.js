// Point d'entrée : routage et coque de l'application.
import { h, clear, toast } from './ui.js';
import {
  state, isOwner, setRole, setShowSecrets, loadConfig, loadIndex, loadProject, saveProject, unloadProject,
} from './store.js';
import { renderLanding } from './views/landing.js';
import { renderProjects } from './views/projects.js';
import { renderCharacters } from './views/characters.js';
import { renderCharacter } from './views/character.js';
import { renderClasses } from './views/classes.js';
import { renderRelations } from './views/relations.js';
import { renderTimeline } from './views/timeline.js';
import { renderSettings } from './views/settings.js';
import { renderMap } from './views/map.js';

const app = document.getElementById('app');

export function go(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return parts;
}

let rendering = false;
async function route() {
  if (rendering) return;
  rendering = true;
  try {
    await doRoute();
  } catch (err) {
    console.error(err);
    clear(app).appendChild(h('div', { class: 'center-page' },
      h('div', { class: 'card narrow' },
        h('h2', {}, 'Une erreur est survenue'),
        h('p', {}, err.message || String(err)),
        h('button', { class: 'btn', onclick: () => go('#/') }, 'Retour à l\'accueil'))));
  } finally {
    rendering = false;
  }
}

async function doRoute() {
  const parts = parseRoute();
  if (!state.config) await loadConfig();

  const privateLocked = state.config.visibility === 'private' && !isOwner();
  if (state.role === 'none' || privateLocked || (state.role === 'owner' && !state.token)) {
    if (privateLocked && state.role === 'viewer') setRole('none');
    if (parts.length) { location.hash = '#/'; return; }
    renderLanding(clear(app), { go });
    return;
  }

  if (!parts.length) { location.hash = '#/projects'; return; }

  if (parts[0] === 'projects') {
    if (!state.index) await loadIndex();
    if (state.project && state.dirty && !window.confirm('Des modifications ne sont pas enregistrées. Quitter quand même ?')) {
      location.hash = `#/p/${state.project.id}/characters`;
      return;
    }
    unloadProject();
    renderShell(null, (main) => renderProjects(main, { go }));
    return;
  }

  if (parts[0] === 'p' && parts[1]) {
    if (!state.index) await loadIndex();
    if (state.project && state.project.id !== parts[1] && state.dirty
      && !window.confirm('Des modifications ne sont pas enregistrées. Changer de projet quand même ?')) {
      location.hash = `#/p/${state.project.id}/characters`;
      return;
    }
    const project = await loadProject(parts[1]);
    const view = parts[2] || 'characters';
    const ctx = { project, go, rerender: route, params: parts.slice(3) };
    const views = {
      characters: renderCharacters,
      character: renderCharacter,
      classes: renderClasses,
      relations: renderRelations,
      timeline: renderTimeline,
      settings: renderSettings,
      map: renderMap,
    };
    const fn = views[view];
    if (!fn) { location.hash = `#/p/${project.id}/characters`; return; }
    renderShell(project, (main) => fn(main, ctx), view);
    return;
  }

  location.hash = '#/projects';
}

function navLink(label, hash, active) {
  return h('a', { class: `nav-link${active ? ' active' : ''}`, href: hash }, label);
}

let currentUpdateSave = null;
document.addEventListener('wm-dirty', () => { if (currentUpdateSave) currentUpdateSave(); });

function renderShell(project, renderMain, view) {
  currentUpdateSave = null;
  clear(app);
  const header = h('header', { class: 'topbar' });
  const brand = h('a', { class: 'brand', href: '#/projects' }, h('span', { class: 'brand-mark' }, '◆'), 'Worldbuilding Manager');
  header.appendChild(brand);

  if (project) {
    const nav = h('nav', { class: 'nav' },
      h('span', { class: 'project-name', title: project.name }, project.name),
      navLink('Personnages', `#/p/${project.id}/characters`, view === 'characters' || view === 'character'),
      navLink('Classes', `#/p/${project.id}/classes`, view === 'classes'),
      navLink('Relations', `#/p/${project.id}/relations`, view === 'relations'),
      navLink('Chronologie', `#/p/${project.id}/timeline`, view === 'timeline'),
      navLink('Carte', `#/p/${project.id}/map`, view === 'map'),
      navLink('Paramètres', `#/p/${project.id}/settings`, view === 'settings'));
    header.appendChild(nav);
  } else {
    header.appendChild(h('nav', { class: 'nav' }));
  }

  const right = h('div', { class: 'topbar-right' });
  right.appendChild(h('span', { class: `role-badge ${state.role}` }, isOwner() ? 'Édition' : 'Spectateur'));
  right.appendChild(h('label', { class: 'toggle', title: 'Afficher les éléments marqués comme secrets (spoilers)' },
    h('input', {
      type: 'checkbox',
      checked: state.showSecrets,
      onchange: (e) => { setShowSecrets(e.target.checked); route(); },
    }),
    h('span', {}, 'Secrets')));

  if (project && isOwner()) {
    const saveBtn = h('button', { class: `btn save-btn${state.dirty ? ' dirty' : ''}` }, state.dirty ? 'Enregistrer •' : 'Enregistré');
    saveBtn.disabled = !state.dirty;
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Enregistrement…';
      try {
        await saveProject();
        toast('Projet enregistré sur GitHub. Le site public se met à jour en une ou deux minutes.', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
      updateSave();
    });
    const updateSave = () => {
      saveBtn.classList.toggle('dirty', state.dirty);
      saveBtn.textContent = state.dirty ? 'Enregistrer •' : 'Enregistré';
      saveBtn.disabled = !state.dirty;
    };
    currentUpdateSave = updateSave;
    right.appendChild(saveBtn);
  }

  right.appendChild(h('button', {
    class: 'btn ghost small',
    onclick: () => {
      if (state.dirty && !window.confirm('Des modifications ne sont pas enregistrées. Se déconnecter quand même ?')) return;
      setRole('none');
      unloadProject();
      state.index = null;
      state.config = null;
      go('#/');
    },
  }, 'Quitter'));
  header.appendChild(right);

  const main = h('main', { class: 'main' });
  app.append(header, main);
  renderMain(main);
}

window.addEventListener('hashchange', route);
window.addEventListener('beforeunload', (e) => {
  if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
});

route();
