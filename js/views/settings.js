// Paramètres du projet et du site.
import { h, field, toast, confirmDialog } from '../ui.js';
import {
  state, isOwner, markDirty, saveConfig, removeProject, normalizeProject,
} from '../store.js';
import { encryptString } from '../crypto.js';
import { checkToken } from '../github.js';

export function renderSettings(root, ctx) {
  const { project, go, rerender } = ctx;
  const owner = isOwner();
  root.appendChild(h('div', { class: 'page-head' }, h('h1', {}, 'Paramètres')));

  // ---------- Projet ----------
  const name = h('input', { type: 'text', value: project.name, disabled: !owner });
  const description = h('textarea', { rows: 3, disabled: !owner }, project.description || '');
  const year = h('input', { type: 'number', value: project.referenceYear, disabled: !owner });
  const month = h('input', { type: 'number', min: 1, max: 12, value: project.referenceMonth, disabled: !owner });
  const day = h('input', { type: 'number', min: 1, max: 31, value: project.referenceDay, disabled: !owner });
  if (owner) {
    name.addEventListener('change', () => { project.name = name.value.trim() || project.name; markDirty(); });
    description.addEventListener('change', () => { project.description = description.value.trim(); markDirty(); });
    year.addEventListener('change', () => { project.referenceYear = Number(year.value) || project.referenceYear; markDirty(); });
    month.addEventListener('change', () => { project.referenceMonth = Math.min(12, Math.max(1, Number(month.value) || 1)); markDirty(); });
    day.addEventListener('change', () => { project.referenceDay = Math.min(31, Math.max(1, Number(day.value) || 1)); markDirty(); });
  }

  const stats = `${project.characters.length} personnages · ${project.classes.length} classes · ${project.relations.length} relations · ${project.events.length} événements`;

  root.appendChild(h('section', { class: 'card section stack' },
    h('h2', {}, 'Projet'),
    h('p', { class: 'muted small' }, stats),
    field('Nom', name),
    field('Description', description),
    h('div', { class: 'row' },
      field('Année de référence', year),
      field('Mois', month),
      field('Jour', day)),
    h('p', { class: 'field-hint' }, 'Date où commence l\'histoire : les âges des fiches sont calculés exactement à cette date (par exemple la rentrée du 1er avril). Laisse 1/1 pour un calcul à l\'année.'),
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn', onclick: () => exportProject(project) }, 'Exporter en JSON'),
      owner ? importButton(project, rerender) : null,
      owner ? h('button', {
        class: 'btn danger ghost',
        onclick: () => confirmDialog(`Supprimer définitivement le projet « ${project.name} » ? (Il restera récupérable dans l'historique GitHub.)`, async () => {
          try {
            await removeProject(project.id);
            toast('Projet supprimé.', 'success');
            go('#/projects');
          } catch (err) { toast(err.message, 'error'); }
        }),
      }, 'Supprimer le projet') : null)));

  if (!owner) return;

  // ---------- Site ----------
  const isPrivate = state.config.visibility === 'private';
  const visBtn = h('button', { class: `btn ${isPrivate ? 'primary' : ''}` }, isPrivate ? 'Rendre le site public' : 'Rendre le site privé');
  visBtn.addEventListener('click', async () => {
    visBtn.disabled = true;
    const before = state.config.visibility;
    state.config.visibility = isPrivate ? 'public' : 'private';
    try {
      await saveConfig(isPrivate ? 'Site rendu public' : 'Site rendu privé');
      toast(isPrivate ? 'Le site est public : le mode spectateur est ouvert.' : 'Le site est privé : le mode spectateur est fermé.', 'success');
      rerender();
    } catch (err) {
      state.config.visibility = before;
      toast(err.message, 'error');
      visBtn.disabled = false;
    }
  });

  root.appendChild(h('section', { class: 'card section stack' },
    h('h2', {}, 'Accès au site'),
    h('p', {}, 'Statut actuel : ', h('strong', {}, isPrivate ? 'privé' : 'public'), '.'),
    h('p', { class: 'muted small' },
      'En mode privé, la page d\'accueil ne propose plus d\'entrer en spectateur. Rappel : le dépôt GitHub étant public, ses fichiers restent lisibles directement sur GitHub par quelqu\'un qui les cherche.'),
    visBtn,
    h('p', { class: 'muted small' }, 'Le changement prend effet pour les visiteurs en une ou deux minutes, le temps que GitHub Pages se mette à jour.')));

  root.appendChild(passwordSection());
}

function exportProject(project) {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `${project.name.replace(/[^\w\- ]+/g, '').trim() || 'projet'}.json` });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

function importButton(project, rerender) {
  const input = h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' } });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      confirmDialog('Remplacer tout le contenu de ce projet par celui du fichier ? (Le nom et l\'identifiant du projet sont conservés.)', () => {
        const keep = { id: project.id, name: project.name };
        normalizeProject(data);
        for (const key of Object.keys(project)) delete project[key];
        Object.assign(project, data, keep);
        markDirty();
        toast('Contenu importé. Pense à enregistrer.', 'success');
        rerender();
      }, 'Remplacer');
    } catch {
      toast('Ce fichier n\'est pas un JSON valide.', 'error');
    }
    input.value = '';
  });
  return h('span', {}, input, h('button', { class: 'btn', onclick: () => input.click() }, 'Importer un JSON'));
}

function passwordSection() {
  const token = h('input', { type: 'password', placeholder: 'Laisser vide pour garder le jeton actuel', autocomplete: 'off' });
  const pwd = h('input', { type: 'password', placeholder: 'Nouveau mot de passe (12 caractères min.)', autocomplete: 'new-password' });
  const pwd2 = h('input', { type: 'password', placeholder: 'Confirmation', autocomplete: 'new-password' });
  const btn = h('button', { class: 'btn', type: 'submit' }, 'Mettre à jour');
  const form = h('form', { class: 'stack' },
    h('h2', {}, 'Mot de passe et jeton GitHub'),
    h('p', { class: 'muted small' }, 'Change ton mot de passe, ou remplace le jeton GitHub quand il arrive à expiration.'),
    field('Nouveau jeton GitHub', token),
    field('Mot de passe', pwd),
    field('Confirmer', pwd2),
    btn);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (pwd.value.length < 12) { toast('Le mot de passe doit faire au moins 12 caractères.', 'error'); return; }
    if (pwd.value !== pwd2.value) { toast('Les mots de passe ne correspondent pas.', 'error'); return; }
    btn.disabled = true;
    try {
      const newToken = token.value.trim() || state.token;
      if (token.value.trim()) {
        const check = await checkToken(newToken);
        if (!check.ok) throw new Error(check.reason);
      }
      state.config.auth = await encryptString(pwd.value, newToken);
      if (newToken !== state.token) { state.token = newToken; try { sessionStorage.setItem('wm-token', newToken); } catch { /* rien */ } }
      await saveConfig('Mise à jour de l\'accès propriétaire');
      toast('Accès mis à jour.', 'success');
      token.value = ''; pwd.value = ''; pwd2.value = '';
    } catch (err) {
      toast(err.message, 'error');
    }
    btn.disabled = false;
  });
  return h('section', { class: 'card section' }, form);
}
