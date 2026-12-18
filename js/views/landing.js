// Accueil : mode spectateur, connexion par mot de passe, configuration initiale.
import { h, field, toast } from '../ui.js';
import { state, setRole, refreshConfigSha, saveConfig } from '../store.js';
import { encryptString, decryptString } from '../crypto.js';
import { checkToken } from '../github.js';
import { REPO } from '../config.js';

export function renderLanding(root, { go }) {
  const cfg = state.config;
  const isPrivate = cfg.visibility === 'private';
  const hasAuth = !!cfg.auth;

  const card = h('div', { class: 'card narrow landing' },
    h('div', { class: 'landing-mark' }, '◆'),
    h('h1', {}, 'Worldbuilding Manager'),
    h('p', { class: 'muted' }, 'Personnages, relations et chronologie de tes univers.'));

  // Mode spectateur
  if (isPrivate) {
    card.appendChild(h('div', { class: 'notice' }, 'Ce projet est actuellement privé. Seul son propriétaire peut y accéder.'));
  } else {
    card.appendChild(h('button', {
      class: 'btn big',
      onclick: () => { setRole('viewer'); go('#/projects'); },
    }, 'Entrer en spectateur'));
  }

  card.appendChild(h('div', { class: 'divider' }, h('span', {}, 'Propriétaire')));

  if (hasAuth) card.appendChild(loginForm(go));
  else card.appendChild(setupForm(go));

  root.appendChild(h('div', { class: 'center-page' }, card));
}

function loginForm(go) {
  const pwd = h('input', { type: 'password', placeholder: 'Mot de passe', autocomplete: 'current-password' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Entrer en mode édition');
  const form = h('form', { class: 'stack' }, pwd, btn);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!pwd.value) return;
    btn.disabled = true;
    btn.textContent = 'Vérification…';
    try {
      let token;
      try {
        token = await decryptString(pwd.value, state.config.auth);
      } catch {
        throw new Error('Mot de passe incorrect.');
      }
      const check = await checkToken(token);
      if (!check.ok) throw new Error(`Mot de passe correct, mais le jeton GitHub ne fonctionne plus : ${check.reason}`);
      setRole('owner', token);
      await refreshConfigSha(token);
      state.index = null;
      go('#/projects');
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Entrer en mode édition';
    }
  });
  return form;
}

function setupForm(go) {
  const token = h('input', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off' });
  const pwd = h('input', { type: 'password', placeholder: 'Au moins 12 caractères', autocomplete: 'new-password' });
  const pwd2 = h('input', { type: 'password', placeholder: 'Confirmation', autocomplete: 'new-password' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Configurer l\'accès propriétaire');

  const form = h('form', { class: 'stack' },
    h('p', { class: 'small muted' },
      'Première utilisation : colle un jeton GitHub qui peut écrire dans le dépôt ',
      h('code', {}, `${REPO.owner}/${REPO.name}`),
      ', puis choisis ton mot de passe. Le jeton sera enregistré chiffré dans le dépôt : seul ton mot de passe peut le déchiffrer.'),
    field('Jeton GitHub (fine-grained)', token),
    field('Mot de passe', pwd),
    field('Confirmer le mot de passe', pwd2),
    btn);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (pwd.value.length < 12) { toast('Choisis un mot de passe d\'au moins 12 caractères.', 'error'); return; }
    if (pwd.value !== pwd2.value) { toast('Les deux mots de passe ne correspondent pas.', 'error'); return; }
    const t = token.value.trim();
    if (!t) { toast('Colle ton jeton GitHub.', 'error'); return; }
    btn.disabled = true;
    btn.textContent = 'Vérification du jeton…';
    try {
      const check = await checkToken(t);
      if (!check.ok) throw new Error(check.reason);
      const auth = await encryptString(pwd.value, t);
      setRole('owner', t);
      await refreshConfigSha(t);
      state.config.auth = auth;
      state.config.visibility = state.config.visibility || 'public';
      await saveConfig('Configuration de l\'accès propriétaire');
      toast('Accès configuré. Tu es connecté en mode édition.', 'success');
      state.index = null;
      go('#/projects');
    } catch (err) {
      setRole('none');
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Configurer l\'accès propriétaire';
    }
  });
  return form;
}
