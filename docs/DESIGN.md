# Design de Fitcalculator (v121, 25/12/2026)

L'essentiel : une action principale par écran, une seule couleur vive (orange), un vrai blanc ou un vrai noir, des gris neutres.

| Mode clair | Mode sombre |
|---|---|
| ![Mode clair](apercus/v119-clair.png) | ![Mode sombre](apercus/v119-sombre.png) |

Données de démonstration.

## Couleurs

Toutes sont dans `design.css`, en variables. Changer une valeur là-bas la change partout.

| Rôle | Variable | Clair | Sombre |
|---|---|---|---|
| Fond | `--bg` | `#FFFFFF` | `#000000` |
| Cartes | `--bg2` | `#F2F2F2` | `#1E1E1E` |
| Cartes des séances du programme | `--hero-bg` | `#E2E2E2` | `#2E2E2E` |
| Fonds secondaires | `--bg3` | `#FFFFFF` | `#0F0F0F` |
| Texte | `--ink` | `#0A0A0A` | `#F5F5F5` |
| Texte secondaire | `--sub` | `#595959` | `#A8A8A8` |
| Traits | `--line` | `#DADADA` | `#383838` |
| Couleur vive (réglable dans Paramètres) | `--ember` | `#FF6A39` | `#FF6A39` |

Règles : pas de gris teinté, pas de gros bloc noir en mode clair, texte noir sur l'orange. En mode clair, les fenêtres sont blanches.
Police : Archivo, en version étroite pour les chiffres.

## Logo

`docs/logo.svg` : jauge de calories et haltère orange (`#FF6A39`) sur fond noir (`#0A0A0A`), choisi par Ilias le 25/12/2026. `icon-192.png`, `icon-512.png` et `apple-touch-icon.png` en sont tirés : carrés pleins, le téléphone arrondit les coins.

## Style iOS « verre »

Dernière partie de `design.css` (v119).

- Le verre (translucide, flou, bord brillant) sert seulement à ce qui flotte : barre d'onglets, séance en cours, messages, croix et retour, suggestions, haut d'une séance. Les cartes restent pleines, pour que les chiffres se lisent.
- Barre d'onglets flottante : `--tab-b` (écart du bas), `--over-tab` (ce qui se pose au-dessus). L'onglet ouvert est dans une bulle grise, icône dans la couleur vive.
- Boutons en capsule, blocs à coins de 26 px, grands titres de 34 px.
- Safari ne sait pas déformer l'image derrière le verre (`backdrop-filter: url()` ignoré) : on s'en tient au flou. Sans flou, ou avec « Réduire la transparence », le verre devient plein.

## Pages de saisie

Fenêtre qui monte du bas : poignée, croix ronde à gauche, titre au milieu. On la ferme par la croix, en touchant à côté ou en tirant l'en-tête vers le bas (sauf le coach, plein écran : la croix seulement). Les confirmations sont une petite fenêtre au centre.

- Un nombre : `.f-row` dans `.f-rows` (un bloc gris ; libellé à gauche, grand chiffre étroit à droite, unité).
- Un choix court : `.seg` (une capsule, le choix fait est dans une bulle). Un choix avec explication : `.f-list` et `.f-opt` (coche à droite).
- Oui ou non : une case `checkbox`, dessinée en interrupteur.
- Un texte : un champ gris arrondi, sans trait. `--fld` est la couleur du champ, `--fld-in` celle d'un champ posé dans un bloc.
- Le résultat et le bouton : `.f-foot`, toujours visible en bas.
- « Mes objectifs » n'enregistre rien tant qu'on n'a pas touché « Enregistrer ».
- Un chiffre porte toujours son unité (g, kcal, kg), en petit et en gris.

## Écrans

- **Aujourd'hui** : calories restantes, macros, « Ajouter un aliment », repas, puis pesée et compléments (cocher, ajouter, supprimer). Toucher un aliment ouvre sa fiche (macros, fibres, modifier, supprimer).
- **Séances** : les séances du programme, toutes avec le même bouton « Démarrer la séance » (l'étiquette « À faire » marque la prochaine, d'abord celle prévue aujourd'hui). Chaque séance a son jour. « Personnaliser » ouvre la page « Ma séance » (nom, jour, exercices, séries, reps) : elle remplace la séance proposée et revient chaque semaine ; un exercice remplacé, ajouté ou retiré pendant la séance est gardé aussi. La poignée ≡ change l'ordre des exercices, l'image près de chaque exercice (`figBtnHtml`) ouvre son mouvement, dans « Ma séance » comme pendant la séance. Ensuite séance libre ou sport, pas et cardio, et les 3 dernières séances. Pendant une séance, un exercice rempli se replie sur une ligne (nom et séries) ; on le touche pour le rouvrir.
- **Progrès** : courbes, bilan de la semaine, calendrier. La carte « Coach calories » n'apparaît que sur l'accueil, quand il y a un ajustement à valider ou à annuler.
- **Profil** : objectif du jour, informations en lecture seule (tout se change dans « Modifier mes objectifs »), paramètres en rubriques repliées.

## Tuto

Cinq étapes, une ou deux phrases chacune : calories restantes, ajouter un aliment, démarrer une séance, courbes, objectifs. La carte reste en bas, au-dessus des onglets, et la partie montrée est entourée. Il s'ouvre après le questionnaire de départ et se relance dans Paramètres. Si un écran change, mettre à jour `TOUR_STEPS` dans `app.js` (`tests/tuto.test.mjs` signale une partie disparue).

## Historique

| Version | PR | Contenu |
|---|---|---|
| v98 | [#15](https://github.com/FitCalculator/fitcalculator.github.io/pull/15) | Design épuré, thème clair ou sombre, accueil simplifié, 4 onglets |
| v99 | [#16](https://github.com/FitCalculator/fitcalculator.github.io/pull/16) | Séances, Profil et leurs fenêtres |
| v100 | [#17](https://github.com/FitCalculator/fitcalculator.github.io/pull/17) | Écrans simplifiés, défauts d'affichage corrigés, vrai blanc et vrai noir |
| v101 | [#18](https://github.com/FitCalculator/fitcalculator.github.io/pull/18) | « Pas et cardio » passe d'Aujourd'hui à Séances, « Coach calories » retiré de Progrès, compléments sur Aujourd'hui, pages de saisie redessinées, objectifs et mensurations dans une seule fenêtre |
| v102 | [#19](https://github.com/FitCalculator/fitcalculator.github.io/pull/19) | Unité (g ou kcal) à côté de chaque chiffre dans les repas, listes déroulantes lisibles en mode sombre |
| v103 | [#20](https://github.com/FitCalculator/fitcalculator.github.io/pull/20) | Scan du code-barres dans « Nouveau complément » : nom, dose et macros de la marque |
| v104 | [#21](https://github.com/FitCalculator/fitcalculator.github.io/pull/21) | Pendant la séance, un exercice rempli se replie sur une ligne ; même gris pour toutes les cartes de séance ; « Comment on calcule » retiré du Profil |
| v105 | [#22](https://github.com/FitCalculator/fitcalculator.github.io/pull/22) | Liste des erreurs retirée de Paramètres : elle se lit dans Supabase, table `app_errors` |
| v106 | [#23](https://github.com/FitCalculator/fitcalculator.github.io/pull/23) | Tout produit scanné rejoint la base commune ; les compléments déjà scannés apparaissent en tapant leur nom |
| v107 | [#24](https://github.com/FitCalculator/fitcalculator.github.io/pull/24) | « Démarrer la séance » plein, dans la couleur principale, sur toutes les cartes de séance |
| v108 | [#25](https://github.com/FitCalculator/fitcalculator.github.io/pull/25) | Rien de visible : chaque erreur enregistrée indique l'écran ouvert et les derniers gestes, sans donnée personnelle |
| v109 | [#26](https://github.com/FitCalculator/fitcalculator.github.io/pull/26) | Produit inconnu au scan : cherché sur internet, sinon saisi une fois ; visible par tous après 10 saisies identiques, bouton « Valeurs fausses » ; dose des compléments en grammes ou en gélules ; codes des boîtes de pharmacie lus |
| v110 | [#27](https://github.com/FitCalculator/fitcalculator.github.io/pull/27) | Calories des sports : valeurs du Compendium 2024 corrigées, dépense de repos déduite, niveaux séparés (zumba, vinyasa, squash loisir…) |
| v111 | [#29](https://github.com/FitCalculator/fitcalculator.github.io/pull/29) | Beaucoup plus de produits de marque dans la recherche d'aliments ; liste de suggestions lisible en mode clair |
| v112 | [#28](https://github.com/FitCalculator/fitcalculator.github.io/pull/28) | « Valeurs fausses » envoie un ticket à vérifier (table `food_reports`), le produit reste visible ; « 3 tranches de pain de mie Jacquet » dans « Ajouter un aliment » remplit les grammes et les valeurs sans l'IA ; suggestions lisibles en mode clair |
| v113 | [#30](https://github.com/FitCalculator/fitcalculator.github.io/pull/30) | Tuto refait : 5 étapes au lieu de 15, adapté aux nouveaux écrans |
| v114 | [#31](https://github.com/FitCalculator/fitcalculator.github.io/pull/31) | « Nouveau complément » propose les produits de toutes les marques d'Open Food Facts en tapant leur nom |
| v115 | [#32](https://github.com/FitCalculator/fitcalculator.github.io/pull/32) | Repas écrit en une phrase : « poulet cuit avec 1 cas d'huile » = le poulet une seule fois et l'huile à part ; plus aucune mention de source ni de calcul sous les aliments (sources citées dans Confidentialité) |
| v116 | [#33](https://github.com/FitCalculator/fitcalculator.github.io/pull/33) | Le texte des notes et du repas est posé sur son trait, le champ grandit avec le texte ; explication retirée de « Sport ou cardio » |
| v117 | [#34](https://github.com/FitCalculator/fitcalculator.github.io/pull/34) | Repas écrit plus intelligent : chaque aliment d'une phrase a sa ligne (sans virgule, cuisson, sauces, fautes de frappe) ; poids réaliste d'une pièce (gousse d'ail 3 g, palourde 15 g) ; aliment simple plutôt qu'une marque non citée ; « quantité à vérifier » et « combien de grammes ? » |
| v118 | [#35](https://github.com/FitCalculator/fitcalculator.github.io/pull/35) | « Personnaliser » sur chaque carte de séance : composer sa séance et choisir son jour ; les exercices remplacés ou supprimés ne reviennent plus la semaine suivante |
| v119 | [#36](https://github.com/FitCalculator/fitcalculator.github.io/pull/36) | Style iOS « verre » sur toute l'app : barre d'onglets flottante, fenêtres arrondies à tirer vers le bas, interrupteurs, champs en blocs |
| v120 | [#38](https://github.com/FitCalculator/fitcalculator.github.io/pull/38) | Exercices : poignée ≡ pour changer l'ordre, image à toucher pour voir le mouvement |
| v121 | [#39](https://github.com/FitCalculator/fitcalculator.github.io/pull/39) | Un exercice écrit à la main montre le mouvement le plus proche ; son nom reste tel quel, et rien ne s'affiche si rien n'est reconnu |

## Avant de modifier

1. Regarder chaque écran en clair et en sombre, y compris une séance en cours : `index.html` contient encore d'anciens styles pensés pour un fond noir.
2. `npm run version` pour monter la version, puis `npm test`.
