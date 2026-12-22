# Glossaire de Fitcalculator

Les mots du domaine, tels qu'ils sont employés dans l'app et dans le code. À relire avant de nommer une fonction ou un test.

- **Objectifs de base** : calories, protéines, glucides et lipides par jour, calculés depuis le profil (`computeGoals`, `nutrition.js`) ou saisis à la main (`profile.goalsAuto` à faux).
- **Dépense au repos (BMR)** : formule de Mifflin-St Jeor (`energyOf`).
- **Dépense totale (TDEE)** : dépense au repos × facteur d'activité selon les séances par semaine, bornées de 2 à 5 (`ACTIVITY_BY_FREQ`).
- **Phase** : `cut` (sèche, −18 %), `maintien`, `bulk` (prise de masse, +10 %) (`PHASE_FACTOR`).
- **Régime** : `omni`, `vegetarien`, `vegan`. En vegan, protéines +10 %.
- **Jour de séance / jour de repos** : un jour de séance est un jour coché dans les réglages, ou un jour où une séance a été faite.
- **Cycle des glucides** : plus de glucides les jours de séance, moins les jours de repos, même moyenne sur la semaine ; jamais moins de 50 g (`carbShift`, `dayGoals`).
- **Objectifs du jour** : objectifs de base ajustés par le cycle des glucides (`goalsFor` dans `app.js`, calcul dans `dayGoals`).
- **Aliment** : valeurs pour 100 g, `k` kcal, `p` protéines, `c` glucides, `f` lipides, `fb` fibres. Sources : base de l'app (`FOOD_DB`), Ciqual, Open Food Facts (OFF), aliments perso (`customFoods`).
- **Contrôle des macros** : un aliment dont une valeur manque, ou dont les kcal ne collent pas avec 4P + 4G + 9L (± 2 × fibres), part en correction chez l'IA (`macroIssue`, `needsMacroFix`).
- **Entrée du journal** : un aliment mangé, avec son poids en grammes et son repas.
- **Recette type** : plat du coach repas, ingrédients avec un rôle (P protéines, C féculent, F matière grasse, V légumes/fruit) et une plage de grammes (`MEAL_TEMPLATES`, `coach-repas.js`).
- **Cible d'un repas** : part de ce qui reste à manger, plafonnée (800 kcal pour un déjeuner ou un dîner) (`mealTarget`).
- **Saisie libre** : texte tapé comme « 200 g de riz, 2 œufs », découpé par `parsePart` puis relié à un aliment par `bestFoodMatch`.
- **File hors ligne** : écritures en attente de réseau, gardées sur l'appareil (`sync.js`).
- **Coach** : l'assistant IA (Edge Function `ai`), modèles gratuits uniquement.
- **Base commune** : table Supabase `foods`, lue par tous les comptes. Une fiche Open Food Facts complète y va tout de suite, relue à la source par la fonction `code-barres`. Aucun compte n'y écrit directement.
- **Saisie en attente** : produit scanné saisi à la main, visible par son auteur seulement. Il rejoint la base commune quand `food_votes_needed()` comptes (10) ont saisi les mêmes valeurs. Ce seuil est défini uniquement dans la base.
- **Signalement** : « Valeurs fausses » envoie un ticket dans la table `food_reports`, avec les bonnes valeurs si la personne les a. Le produit reste visible. Dans Supabase, passer `status` à `corrige` recopie `good_kcal`, `good_protein`, `good_carbs` et `good_fat` dans `foods` ; `rejete` ne change rien.
