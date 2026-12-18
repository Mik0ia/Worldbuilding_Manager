# Worldbuilding Manager

Un outil web pour organiser les personnages, les relations et la chronologie d'un univers de fiction.
Le site est statique (HTML, CSS, JavaScript) et hébergé par GitHub Pages. Toutes les données sont des
fichiers JSON dans ce dépôt.

## Fonctionnalités

- **Projets** : un projet par univers, avec une année de référence pour le calcul des âges.
- **Classes de personnages** : chaque classe définit ses propres champs (texte, nombre, choix, personnage lié…).
  Un personnage peut appartenir à plusieurs classes.
- **Fiches de personnages** : dates de naissance et de mort, champs des classes, description, notes.
- **Onglets de relations** : famille, hiérarchie ou tout onglet personnalisé, affichés en arbre ou en réseau.
  Chaque relation peut avoir une date de début et de fin.
- **Chronologie** : frise des vies, curseur d'année, événements et périodes. Pour une année donnée : qui est
  en vie, l'âge de chacun, naissances, décès et événements.
- **Carte du monde** : pins et zones (surfaces ou trajets) datés, affichés selon l'année choisie. Ajout au clic
  ou par coordonnées, liens vers les fiches et vers la chronologie.
- **Secrets** : personnages, relations et événements peuvent être marqués comme secrets (spoilers),
  masqués tant que l'option « Secrets » est désactivée.
- **Accès** : mode spectateur (lecture seule) ou mode édition protégé par mot de passe. Le site peut être
  rendu privé pour fermer le mode spectateur.

## Mise en route

### 1. Activer GitHub Pages

Dans le dépôt : **Settings → Pages → Build and deployment → Source : Deploy from a branch**,
branche `main`, dossier `/ (root)`. Le site sera disponible à l'adresse
`https://mik0ia.github.io/worldbuilding_manager/`.

### 2. Créer un jeton GitHub pour le mode édition

Le site enregistre les modifications grâce à un jeton GitHub limité à ce dépôt.

1. Va sur **github.com → Settings → Developer settings → Personal access tokens → Fine-grained tokens**
   → **Generate new token**.
2. *Repository access* : **Only select repositories** → `worldbuilding_manager`.
3. *Permissions → Repository permissions* : **Contents : Read and write**.
4. Choisis une date d'expiration, puis génère le jeton et copie-le.

### 3. Configurer l'accès propriétaire

Ouvre le site. À la première visite, l'accueil propose de coller le jeton et de choisir un mot de passe.
Le jeton est **chiffré avec ton mot de passe** (AES-GCM, clé dérivée par PBKDF2) puis enregistré dans
`data/config.json`. Il n'est jamais stocké en clair. Ensuite, seul le mot de passe est demandé.

> Ne colle jamais ton jeton ailleurs que dans le site (ni dans un message, ni dans un fichier du dépôt).

Choisis un mot de passe long : le jeton chiffré étant public, un mot de passe faible pourrait être deviné
par force brute.

## Limites à connaître

- **Le dépôt est public** : les fichiers de `data/` sont lisibles directement sur GitHub par quiconque les
  cherche, y compris les éléments marqués comme secrets. Le mode privé ferme seulement l'accès par le site.
- **Délai de publication** : après un enregistrement, GitHub Pages met une ou deux minutes à se mettre à jour
  pour les visiteurs. En mode édition, les données sont lues directement depuis GitHub et sont toujours à jour.
- **Une modification à la fois** : si le même projet est modifié depuis deux onglets, le second enregistrement
  est refusé. Il suffit de recharger la page.
- **Jeton expiré ou mot de passe oublié** : modifie `data/config.json` directement sur GitHub en remplaçant
  la valeur de `"auth"` par `null`, puis refais la configuration depuis le site avec un nouveau jeton.

## Structure

```
index.html              Page unique de l'application
css/style.css           Styles
js/                     Code (modules ES, sans étape de compilation)
  app.js                Routage et barre de navigation
  store.js              État, chargement et enregistrement
  github.js             Accès à l'API GitHub
  crypto.js             Chiffrement du jeton
  views/                Écrans (personnages, classes, relations, chronologie, paramètres)
vendor/vis-network.min.js  Bibliothèque de graphes (vis-network 9.1.9, licence Apache-2.0 / MIT)
images/world.svg        Fond de carte (équirectangulaire, 85° N à 60° S), données Natural Earth via world-atlas
data/config.json        Visibilité du site et jeton chiffré
data/index.json         Liste des projets
data/projects/*.json    Un fichier par projet
```

## Format d'un projet

```json
{
  "id": "…", "name": "…", "referenceYear": 2005,
  "classes":       [{ "id", "name", "color", "fields": [{ "id", "label", "type", "options", "card" }] }],
  "characters":    [{ "id", "name", "nativeName", "subtitle", "gender", "birth": { "y", "m", "d", "approx" },
                      "death": {…}, "classIds": [], "values": { "<fieldId>": … }, "description", "notes", "secret" }],
  "relationTypes": [{ "id", "name", "layout": "tree|network",
                      "kinds": [{ "id", "label", "reverseLabel", "symmetric", "structural" }] }],
  "relations":     [{ "id", "typeId", "kindId", "from", "to", "start", "end", "note", "secret" }],
  "events":        [{ "id", "year", "endYear", "title", "description", "characterIds": [], "secret" }]
}
```

Types de champs : `text`, `longtext`, `number`, `select`, `multiselect`, `character`, `boolean`, `url`.
