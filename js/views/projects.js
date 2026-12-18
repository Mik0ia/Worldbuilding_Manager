// Liste des projets.
import { h, field, modal, toast, emptyState } from '../ui.js';
import { state, isOwner, createProject } from '../store.js';

export function renderProjects(root, { go }) {
  const list = state.index.projects;
  const head = h('div', { class: 'page-head' },
    h('div', {}, h('h1', {}, 'Projets'), h('p', { class: 'muted' }, `${list.length} projet${list.length > 1 ? 's' : ''}`)),
    isOwner() ? h('button', { class: 'btn primary', onclick: () => openCreate(go) }, '+ Nouveau projet') : null);

  const grid = h('div', { class: 'grid' },
    list.map((p) => h('a', { class: 'card project-card', href: `#/p/${p.id}/characters` },
      h('h2', {}, p.name),
      p.description ? h('p', { class: 'muted' }, p.description) : null)));

  root.append(head, list.length ? grid : emptyState(isOwner()
    ? 'Aucun projet pour l\'instant. Crée le premier.'
    : 'Aucun projet n\'a encore été publié.'));
}

function openCreate(go) {
  const name = h('input', { type: 'text', placeholder: 'Nom du projet' });
  const year = h('input', { type: 'number', value: new Date().getFullYear() });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Créer');
  const form = h('form', { class: 'stack' },
    field('Nom', name),
    field('Année de référence', year, 'L\'année où se déroule l\'histoire principale. Sert au calcul des âges.'),
    h('div', { class: 'row end' }, btn));
  const close = modal('Nouveau projet', form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!name.value.trim()) return;
    btn.disabled = true;
    btn.textContent = 'Création…';
    try {
      const p = await createProject(name.value.trim(), Number(year.value));
      close();
      go(`#/p/${p.id}/characters`);
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Créer';
    }
  });
}
