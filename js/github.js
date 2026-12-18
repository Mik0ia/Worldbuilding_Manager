// Lecture et écriture des fichiers du dépôt via l'API GitHub.
import { REPO } from './config.js';

const API = 'https://api.github.com';

function b64EncodeUtf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function b64DecodeUtf8(b64) {
  const bin = atob(b64.replace(/\n/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function headers(token, accept = 'application/vnd.github+json') {
  const h = { Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

function contentsUrl(path) {
  return `${API}/repos/${REPO.owner}/${REPO.name}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
}

export class GitHubError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// Renvoie { text, sha } ou null si le fichier n'existe pas.
export async function getFile(path, token) {
  const res = await fetch(`${contentsUrl(path)}?ref=${REPO.branch}&t=${Date.now()}`, {
    headers: headers(token), cache: 'no-store',
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new GitHubError(`Lecture impossible de ${path} (${res.status})`, res.status);
  const meta = await res.json();
  if (meta.content) return { text: b64DecodeUtf8(meta.content), sha: meta.sha };
  // Fichiers de plus de 1 Mo : on demande le contenu brut.
  const raw = await fetch(`${contentsUrl(path)}?ref=${REPO.branch}`, {
    headers: headers(token, 'application/vnd.github.raw'), cache: 'no-store',
  });
  if (!raw.ok) throw new GitHubError(`Lecture impossible de ${path} (${raw.status})`, raw.status);
  return { text: await raw.text(), sha: meta.sha };
}

// Écrit un fichier et renvoie son nouveau sha.
export async function putFile(path, text, message, token, sha) {
  const body = { message, content: b64EncodeUtf8(text), branch: REPO.branch };
  if (sha) body.sha = sha;
  const res = await fetch(contentsUrl(path), {
    method: 'PUT', headers: { ...headers(token), 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (res.status === 409 || res.status === 422) {
    throw new GitHubError(
      `Le fichier ${path} a été modifié ailleurs depuis son chargement. Recharge la page avant d'enregistrer.`, res.status,
    );
  }
  if (!res.ok) throw new GitHubError(`Enregistrement impossible de ${path} (${res.status})`, res.status);
  const data = await res.json();
  return data.content.sha;
}

// Écrit un fichier binaire déjà encodé en base64.
export async function putBase64(path, b64, message, token) {
  const res = await fetch(contentsUrl(path), {
    method: 'PUT',
    headers: { ...headers(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, content: b64, branch: REPO.branch }),
  });
  if (!res.ok) throw new GitHubError(`Envoi impossible de ${path} (${res.status})`, res.status);
}

// Supprime un fichier dont on ne connaît pas le sha. Sans erreur s'il n'existe pas.
export async function deleteByPath(path, message, token) {
  const res = await fetch(`${contentsUrl(path)}?ref=${REPO.branch}&t=${Date.now()}`, { headers: headers(token), cache: 'no-store' });
  if (!res.ok) return;
  const meta = await res.json();
  if (meta && meta.sha) await deleteFile(path, message, token, meta.sha);
}

export async function deleteFile(path, message, token, sha) {
  const res = await fetch(contentsUrl(path), {
    method: 'DELETE',
    headers: { ...headers(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, sha, branch: REPO.branch }),
  });
  if (!res.ok && res.status !== 404) throw new GitHubError(`Suppression impossible de ${path} (${res.status})`, res.status);
}

// Vérifie qu'un jeton peut écrire dans le dépôt.
export async function checkToken(token) {
  const res = await fetch(`${API}/repos/${REPO.owner}/${REPO.name}`, { headers: headers(token), cache: 'no-store' });
  if (res.status === 401) return { ok: false, reason: 'Jeton invalide ou expiré.' };
  if (!res.ok) return { ok: false, reason: `Le dépôt est inaccessible avec ce jeton (${res.status}).` };
  const data = await res.json();
  if (data.permissions && data.permissions.push === false) {
    return { ok: false, reason: 'Ce jeton ne peut que lire le dépôt : il lui faut le droit « Contents : Read and write ».' };
  }
  return { ok: true };
}
