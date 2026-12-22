# Design de Fitcalculator (v100, 22/12/2026)

L'essentiel : une action principale par écran, une seule couleur vive (orange), un vrai blanc ou un vrai noir, des gris neutres.

| Mode clair | Mode sombre |
|---|---|
| ![Mode clair](apercus/v100-mode-blanc.png) | ![Mode sombre](apercus/v100-mode-noir.png) |

Données de démonstration.

## Couleurs

Toutes sont dans `design.css`, en variables. Changer une valeur là-bas la change partout.

| Rôle | Variable | Clair | Sombre |
|---|---|---|---|
| Fond | `--bg` | `#FFFFFF` | `#000000` |
| Cartes | `--bg2` | `#F2F2F2` | `#1E1E1E` |
| Carte de la prochaine séance | `--hero-bg` | `#E2E2E2` | `#2E2E2E` |
| Champs de saisie | `--bg3` | `#FFFFFF` | `#0F0F0F` |
| Texte | `--ink` | `#0A0A0A` | `#F5F5F5` |
| Texte secondaire | `--sub` | `#595959` | `#A8A8A8` |
| Traits | `--line` | `#DADADA` | `#383838` |
| Couleur vive (réglable dans Paramètres) | `--ember` | `#FF6A39` | `#FF6A39` |

Règles : pas de gris teinté, pas de gros bloc noir en mode clair, texte noir sur l'orange. En mode clair, les fenêtres sont blanches avec des champs gris.
Police : Archivo, en version étroite pour les chiffres.

## Écrans

- **Aujourd'hui** : calories restantes, macros, « Ajouter un aliment », repas, puis ce qu'il reste à faire. Toucher un aliment ouvre sa fiche (macros, fibres, modifier, supprimer).
- **Séances** : la prochaine séance avec « Démarrer la séance », puis séance libre ou sport, pas et cardio, et les 3 dernières séances.
- **Progrès** : courbes, bilan de la semaine, calendrier. La carte « Coach calories » n'apparaît que sur l'accueil, quand il y a un ajustement à valider ou à annuler.
- **Profil** : objectif du jour, informations, compléments, paramètres en rubriques repliées.

## Historique

| Version | PR | Contenu |
|---|---|---|
| v98 | [#15](https://github.com/FitCalculator/fitcalculator.github.io/pull/15) | Design épuré, thème clair ou sombre, accueil simplifié, 4 onglets |
| v99 | [#16](https://github.com/FitCalculator/fitcalculator.github.io/pull/16) | Séances, Profil et leurs fenêtres |
| v100 | [#17](https://github.com/FitCalculator/fitcalculator.github.io/pull/17) | Écrans simplifiés, défauts d'affichage corrigés, vrai blanc et vrai noir |
| v101 | [#18](https://github.com/FitCalculator/fitcalculator.github.io/pull/18) | « Pas et cardio » passe d'Aujourd'hui à Séances, « Coach calories » retiré de Progrès |

## Avant de modifier

1. Regarder chaque écran en clair et en sombre, y compris une séance en cours : `index.html` contient encore d'anciens styles pensés pour un fond noir.
2. `npm run version` pour monter la version, puis `npm test`.
