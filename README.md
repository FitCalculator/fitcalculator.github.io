# Fitcalculator

Suivi nutrition et musculation (calories, macros, séances, coach repas). Application web installable sur iPhone et Android.

## Organisation des fichiers

Pas d'outil de build : les fichiers sont servis tels quels par GitHub Pages.

- `index.html` : la page (HTML + CSS).
- `auth.js` : connexion Supabase, puis lance dans l'ordre les fichiers listés dans `<script id="appMain">` d'`index.html`.
- `data/i18n-en.js`, `data/foods.js`, `data/exercises.js` : données (traductions anglaises, base alimentaire, base d'exercices).
- `nutrition.js` : le calcul nutrition (objectifs, cycle des glucides, contrôle des macros d'un aliment), sans DOM ni Supabase ; chargé avant `app.js`.
- `app.js` : le reste de l'application (écrans, journal, séances, coach).
- `ciqual.json` (chargé à l'ouverture) et `off.json` (produits de marque, chargé seulement quand une recherche d'aliment en a besoin).
- `sw.js` : cache hors ligne. À chaque version, changer `?v=NN` dans `index.html`, `sw.js` et `CACHE` (un test vérifie qu'ils sont identiques).
- `GLOSSARY.md` : les mots du domaine (objectifs, cycle des glucides, contrôle des macros…).

## Tests

Le calcul nutrition (`nutrition.js`, chargé tel quel), les fibres, les dessins d'exercices et la cohérence des scripts (versions, noms en double) sont testés avec Node 22, sans dépendance :

```
npm test
```

Les tests tournent automatiquement sur GitHub Actions à chaque push et pull request.
