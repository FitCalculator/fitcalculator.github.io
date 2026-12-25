# Fitcalculator

Suivi nutrition et musculation (calories, macros, séances, coach repas). Application web installable sur iPhone et Android.

## Organisation des fichiers

Pas d'outil de build : les fichiers sont servis tels quels par GitHub Pages.

- `index.html` : la page (HTML + CSS).
- `sync.js` : stockage des données du compte (Supabase) avec la file hors ligne.
- `erreurs.js` : écran ouvert et derniers gestes ajoutés à chaque erreur (table `app_errors`, colonne `stack`), sans donnée personnelle.
- `auth.js` : connexion Supabase, puis lance dans l'ordre les fichiers listés dans `<script id="appMain">` d'`index.html`.
- `data/i18n-en.js`, `data/foods.js`, `data/exercises.js` : données (traductions anglaises, base alimentaire, base d'exercices).
- Modules sans DOM ni Supabase, chargés avant `app.js` et testés tels quels :
  - `nutrition.js` : objectifs, cycle des glucides, contrôle des macros d'un aliment ;
  - `journal.js` : totaux du jour, fibres, fer et oméga-3 ;
  - `exos-proches.js` : exercice du répertoire le plus proche d'un nom écrit à la main, pour montrer son mouvement ;
  - `semaine.js` : jour de la semaine de chaque séance du programme ;
  - `recherche-aliments.js` : saisie libre (« 200 g de riz »), aliment le plus proche, classement ;
  - `coach-repas.js` : recettes types, portions ajustées, cible de chaque repas, régime d'un aliment.
- `app.js` : le reste de l'application (écrans, journal, séances, coach).
- `ciqual.json` (chargé à l'ouverture).
- `produits.js` : lecture de la grande base de produits de marque (Open Food Facts, licence ODbL), découpée en petits fichiers par début de mot. Une recherche ne lit que le fichier utile.
  - La base (`produits/`) n'est pas dans le dépôt : `.github/workflows/base-marques.yml` la refait chaque lundi avec `scripts/base-marques.mjs`, la range dans la version GitHub « base-produits », et `deploy.yml` l'ajoute au site.
  - GitHub arrête les tâches programmées d'un dépôt public après 60 jours sans activité : il suffit de la réactiver dans l'onglet Actions.
  - `produits/complements/` : tous les compléments, quel que soit le pays, même sans macros ; proposés dans « Nouveau complément ».
  - `off.json` : ancienne base (72 000 produits), utilisée seulement si la grande est absente.
- `sw.js` : cache hors ligne. À chaque version : `npm run version` (change `?v=NN` dans `index.html` et `sw.js`, et `CACHE`) ; un test vérifie qu'ils sont identiques.
- `GLOSSARY.md` : les mots du domaine (objectifs, cycle des glucides, contrôle des macros…).

## Design

Couleurs, écrans, aperçus et historique des versions : [docs/DESIGN.md](docs/DESIGN.md).

## Tests

Les modules ci-dessus, la file hors ligne (faux Supabase), les fibres, les dessins d'exercices et la cohérence des scripts (versions, noms en double) sont testés avec Node 22, sans dépendance :

```
npm test
```

Les tests tournent automatiquement sur GitHub Actions à chaque push et pull request.
