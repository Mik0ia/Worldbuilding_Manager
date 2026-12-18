// Dépôt GitHub qui contient le site et ses données.
export const REPO = {
  owner: 'Mik0ia',
  name: 'worldbuilding_manager',
  branch: 'main',
};

export const PATHS = {
  config: 'data/config.json',
  index: 'data/index.json',
  project: (id) => `data/projects/${id}.json`,
  image: (projectId, charId) => `images/${projectId}/${charId}-${Date.now().toString(36)}.webp`,
};

// Les images sont servies par raw.githubusercontent.com : disponibles dès l'envoi, sans attendre GitHub Pages.
export const RAW_BASE = `https://raw.githubusercontent.com/${REPO.owner}/${REPO.name}/${REPO.branch}/`;

export const ZODIAC = [
  'Bélier', 'Taureau', 'Gémeaux', 'Cancer', 'Lion', 'Vierge',
  'Balance', 'Scorpion', 'Sagittaire', 'Capricorne', 'Verseau', 'Poissons', 'Serpentaire',
];

export const FIELD_TYPES = {
  text: 'Texte court',
  longtext: 'Texte long',
  number: 'Nombre',
  select: 'Choix unique',
  multiselect: 'Choix multiples',
  character: 'Personnage',
  characters: 'Personnages (plusieurs)',
  boolean: 'Oui / Non',
  url: 'Lien (URL)',
};

export const PALETTE = [
  '#4fd1c5', '#f6ad55', '#b794f4', '#63b3ed', '#fc8181', '#68d391',
  '#f687b3', '#faf089', '#76e4f7', '#ed8936', '#9f7aea', '#a0aec0',
];
