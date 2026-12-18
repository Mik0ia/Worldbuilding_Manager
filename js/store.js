// État de l'application, chargement et enregistrement des données.
import { PATHS } from './config.js';
import { getFile, putFile, deleteFile, deleteByPath } from './github.js';

function sessionGet(key) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function sessionSet(key, value) {
  try {
    if (value === null || value === undefined) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch { /* stockage indisponible : la session ne survivra pas au rechargement */ }
}

export const state = {
  role: sessionGet('wm-role') || 'none', // 'none' | 'viewer' | 'owner'
  token: sessionGet('wm-token'),
  config: null,
  configSha: null,
  index: null,
  indexSha: null,
  project: null,
  projectSha: null,
  dirty: false,
  showSecrets: sessionGet('wm-secrets') === '1',
  pendingImageDeletes: [], // anciennes illustrations à supprimer au prochain enregistrement
};

export const isOwner = () => state.role === 'owner' && !!state.token;

export function setRole(role, token = null) {
  state.role = role;
  state.token = token;
  sessionSet('wm-role', role === 'none' ? null : role);
  sessionSet('wm-token', token);
  if (role === 'owner') setShowSecrets(true);
}

export function setShowSecrets(value) {
  state.showSecrets = value;
  sessionSet('wm-secrets', value ? '1' : null);
}

export function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

// Lit un fichier JSON : via l'API (frais) pour le propriétaire, via le site sinon.
async function readJson(path) {
  if (isOwner()) {
    const file = await getFile(path, state.token);
    if (!file) return { data: null, sha: null };
    return { data: JSON.parse(file.text), sha: file.sha };
  }
  const res = await fetch(`${path}?v=${Date.now()}`, { cache: 'no-store' });
  if (res.status === 404) return { data: null, sha: null };
  if (!res.ok) throw new Error(`Lecture impossible de ${path} (${res.status})`);
  return { data: await res.json(), sha: null };
}

async function writeJson(path, data, message, sha) {
  return putFile(path, `${JSON.stringify(data, null, 2)}\n`, message, state.token, sha);
}

export async function loadConfig() {
  // Le statut privé/public est lu sans jeton pour que l'accueil fonctionne pour tout le monde.
  const res = await fetch(`${PATHS.config}?v=${Date.now()}`, { cache: 'no-store' });
  state.config = res.ok ? await res.json() : { visibility: 'public', auth: null };
  if (isOwner()) {
    const fresh = await getFile(PATHS.config, state.token);
    if (fresh) { state.config = JSON.parse(fresh.text); state.configSha = fresh.sha; }
  }
  return state.config;
}

export async function refreshConfigSha(token) {
  const file = await getFile(PATHS.config, token);
  state.configSha = file ? file.sha : null;
  if (file) state.config = JSON.parse(file.text);
}

export async function saveConfig(message) {
  state.configSha = await writeJson(PATHS.config, state.config, message, state.configSha);
}

export async function loadIndex() {
  const { data, sha } = await readJson(PATHS.index);
  state.index = data || { projects: [] };
  state.indexSha = sha;
  return state.index;
}

export async function saveIndex(message) {
  state.indexSha = await writeJson(PATHS.index, state.index, message, state.indexSha);
}

export async function loadProject(id) {
  if (state.project && state.project.id === id) return state.project;
  const { data, sha } = await readJson(PATHS.project(id));
  if (!data) throw new Error('Projet introuvable.');
  state.project = normalizeProject(data);
  state.projectSha = sha;
  state.dirty = false;
  return state.project;
}

export function unloadProject() {
  state.pendingImageDeletes = [];
  state.project = null;
  state.projectSha = null;
  state.dirty = false;
}

export async function saveProject() {
  const p = state.project;
  state.projectSha = await writeJson(PATHS.project(p.id), p, `Mise à jour du projet « ${p.name} »`, state.projectSha);
  const entry = state.index && state.index.projects.find((e) => e.id === p.id);
  if (entry && (entry.name !== p.name || entry.description !== p.description)) {
    entry.name = p.name;
    entry.description = p.description;
    await saveIndex(`Renommage du projet « ${p.name} »`);
  }
  state.dirty = false;
  const toDelete = state.pendingImageDeletes.splice(0);
  for (const path of toDelete) {
    // Ne supprime pas une image encore utilisée par un personnage.
    if (p.characters.some((c) => c.image === path)) continue;
    deleteByPath(path, 'Suppression d\'une ancienne illustration', state.token).catch(() => {});
  }
}

export function markDirty() {
  state.dirty = true;
  document.dispatchEvent(new CustomEvent('wm-dirty'));
}

export function defaultProject(name, referenceYear) {
  return normalizeProject({
    id: uid('proj'),
    name,
    description: '',
    referenceYear,
    classes: [],
    characters: [],
    relationTypes: [
      {
        id: uid('rt'),
        name: 'Famille',
        layout: 'tree',
        kinds: [
          { id: uid('k'), label: 'parent de', reverseLabel: 'enfant de', symmetric: false, structural: true },
          { id: uid('k'), label: 'parent adoptif de', reverseLabel: 'enfant adoptif de', symmetric: false, structural: true },
          { id: uid('k'), label: 'frère / sœur de', reverseLabel: 'frère / sœur de', symmetric: true, structural: false },
          { id: uid('k'), label: 'conjoint de', reverseLabel: 'conjoint de', symmetric: true, structural: false },
        ],
      },
      {
        id: uid('rt'),
        name: 'Hiérarchie',
        layout: 'tree',
        kinds: [
          { id: uid('k'), label: 'supérieur de', reverseLabel: 'subordonné de', symmetric: false, structural: true },
        ],
      },
    ],
    relations: [],
    events: [],
  });
}

export function normalizeProject(p) {
  p.classes = p.classes || [];
  p.characters = p.characters || [];
  p.relationTypes = p.relationTypes || [];
  p.relations = p.relations || [];
  p.events = p.events || [];
  p.map = p.map || { pins: [], zones: [] };
  p.map.pins = p.map.pins || [];
  p.map.zones = p.map.zones || [];
  p.referenceYear = Number(p.referenceYear) || new Date().getFullYear();
  p.referenceMonth = Number(p.referenceMonth) || 1;
  p.referenceDay = Number(p.referenceDay) || 1;
  for (const c of p.characters) {
    c.classIds = c.classIds || [];
    c.values = c.values || {};
    c.birth = c.birth || {};
    c.death = c.death || {};
  }
  for (const cl of p.classes) cl.fields = cl.fields || [];
  for (const rt of p.relationTypes) rt.kinds = rt.kinds || [];
  for (const ev of p.events) ev.characterIds = ev.characterIds || [];
  return p;
}

export async function createProject(name, referenceYear) {
  const p = defaultProject(name, referenceYear);
  const sha = await writeJson(PATHS.project(p.id), p, `Création du projet « ${name} »`, null);
  state.index.projects.push({ id: p.id, name: p.name, description: p.description });
  await saveIndex(`Ajout du projet « ${name} » à l'index`);
  state.project = p;
  state.projectSha = sha;
  state.dirty = false;
  return p;
}

export async function removeProject(id) {
  const file = await getFile(PATHS.project(id), state.token);
  if (file) await deleteFile(PATHS.project(id), 'Suppression d\'un projet', state.token, file.sha);
  state.index.projects = state.index.projects.filter((e) => e.id !== id);
  await saveIndex('Retrait d\'un projet de l\'index');
  unloadProject();
}

// ---------- Aides sur le modèle ----------

export function visibleCharacters(p) {
  return p.characters.filter((c) => state.showSecrets || !c.secret);
}

export function charById(p, id) {
  return p.characters.find((c) => c.id === id);
}

export function classById(p, id) {
  return p.classes.find((c) => c.id === id);
}

export function relationIsVisible(p, r) {
  if (state.showSecrets) return true;
  if (r.secret) return false;
  const a = charById(p, r.from);
  const b = charById(p, r.to);
  return a && b && !a.secret && !b.secret;
}

export function eventIsVisible(e) {
  return state.showSecrets || !e.secret;
}

// Statut d'un personnage pour une année donnée.
export function statusAt(c, year) {
  const by = Number(c.birth && c.birth.y);
  const dy = Number(c.death && c.death.y);
  if (!by) return { status: 'unknown', age: null };
  if (year < by) return { status: 'unborn', age: null };
  if (dy && year > dy) return { status: 'dead', age: dy - by };
  return { status: dy && year === dy ? 'dies' : 'alive', age: year - by };
}

// Âge exact à une date précise (utilise le mois et le jour de naissance s'ils sont connus).
export function statusOn(c, y, m, d) {
  const b = c.birth || {};
  const dt = c.death || {};
  if (!b.y) return { status: 'unknown', age: null };
  const before = (a, bb) => {
    if (a.y !== bb.y) return a.y < bb.y;
    if (!a.m || !bb.m) return false;
    if (a.m !== bb.m) return a.m < bb.m;
    if (!a.d || !bb.d) return false;
    return a.d < bb.d;
  };
  const date = { y, m, d };
  const ageOn = (at) => {
    let age = at.y - b.y;
    if (b.m && at.m && (at.m < b.m || (at.m === b.m && b.d && at.d && at.d < b.d))) age -= 1;
    return age;
  };
  if (before(date, b)) return { status: 'unborn', age: null };
  if (dt.y && before(dt, date)) return { status: 'dead', age: ageOn(dt) };
  return { status: 'alive', age: Math.max(0, ageOn(date)) };
}

export function referenceLabel(p) {
  if (p.referenceMonth === 1 && p.referenceDay === 1) return String(p.referenceYear);
  return `${String(p.referenceDay).padStart(2, '0')}/${String(p.referenceMonth).padStart(2, '0')}/${p.referenceYear}`;
}

export function formatDate(d) {
  if (!d || !d.y) return '';
  const parts = [];
  if (d.d) parts.push(String(d.d).padStart(2, '0'));
  if (d.m) parts.push(String(d.m).padStart(2, '0'));
  parts.push(String(d.y));
  return parts.join('/') + (d.approx ? ' (env.)' : '');
}

export function relationLabel(p, r, perspectiveId) {
  const type = p.relationTypes.find((t) => t.id === r.typeId);
  const kind = type && type.kinds.find((k) => k.id === r.kindId);
  if (!kind) return 'lié à';
  if (kind.symmetric || r.from === perspectiveId) return kind.label;
  return kind.reverseLabel || kind.label;
}

// ---------- Champs réciproques (ex. Pilote → Kijin et Kijin → Pilotes) ----------

export function fieldById(p, fieldId) {
  for (const cl of p.classes) {
    const f = cl.fields.find((x) => x.id === fieldId);
    if (f) return f;
  }
  return null;
}

const asList = (v) => (Array.isArray(v) ? v : (v ? [v] : []));

// Répercute sur les autres fiches un changement d'un champ qui a un champ réciproque.
export function syncInverse(p, c, f, oldValue, newValue) {
  if (!f.inverseFieldId) return;
  const inv = fieldById(p, f.inverseFieldId);
  if (!inv) return;
  const before = new Set(asList(oldValue));
  const after = new Set(asList(newValue));
  for (const id of before) {
    if (after.has(id)) continue;
    const t = charById(p, id);
    if (!t) continue;
    const rest = asList(t.values[inv.id]).filter((x) => x !== c.id);
    if (inv.type === 'characters') { if (rest.length) t.values[inv.id] = rest; else delete t.values[inv.id]; }
    else if (t.values[inv.id] === c.id) delete t.values[inv.id];
  }
  for (const id of after) {
    if (before.has(id)) continue;
    const t = charById(p, id);
    if (!t) continue;
    if (inv.type === 'characters') {
      const list = asList(t.values[inv.id]);
      if (!list.includes(c.id)) t.values[inv.id] = [...list, c.id];
    } else {
      t.values[inv.id] = c.id;
    }
  }
}

// Retire un personnage supprimé de tous les champs qui le citent.
export function removeReferences(p, id) {
  for (const cl of p.classes) {
    for (const f of cl.fields) {
      if (f.type !== 'character' && f.type !== 'characters') continue;
      for (const c of p.characters) {
        const v = c.values[f.id];
        if (v === id) delete c.values[f.id];
        else if (Array.isArray(v) && v.includes(id)) {
          const rest = v.filter((x) => x !== id);
          if (rest.length) c.values[f.id] = rest; else delete c.values[f.id];
        }
      }
    }
  }
}
