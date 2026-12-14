# Fitcalculator

Suivi nutrition et musculation (calories, macros, séances, coach repas). Application web installable sur iPhone et Android.

## Tests

Les formules de calcul des calories et des macros (`computeGoals`, lu dans `app.js` s'il existe, sinon dans `index.html`) sont testées avec Node 22, sans dépendance :

```
npm test
```

Les tests tournent automatiquement sur GitHub Actions à chaque push et pull request.
