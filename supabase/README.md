# Supabase

Copie de sauvegarde de ce qui tourne sur Supabase (rien n'est exécuté par GitHub Pages). Aucune clé ni donnée d'utilisateur ici.

## Base de données (`migrations/`)

- `20261214190000_schema_snapshot.sql` : structure complète de la base en ligne au 14/12/2026 (tables, index, fonctions dont `ai_take_quota`, déclencheurs, droits, règles RLS, sauvegardes de nuit, tâches pg_cron). Permet de recréer la base sur un projet vide.
- `20261214191000_user_docs_path_owner.sql` : correctif RLS (un compte ne peut plus écrire sous le chemin d'un autre ; sauvegardes séparées par compte).

Toute modification de la base en ligne doit être ajoutée ici sous forme d'un nouveau fichier daté.

## Edge Functions (`functions/`)

- `functions/ai` : coach IA via OpenRouter (modèles gratuits `:free` uniquement). Les clés sont des secrets Supabase (`GEMMA_API_KEY_31B`, `GEMMA_API_KEY`), jamais dans ce dépôt. Quota quotidien via `AI_DAILY_LIMIT` et la fonction SQL `ai_take_quota`.
- `functions/code-barres` : nom et marque d'un produit absent de la base commune et d'Open Food Facts, via UPCitemdb (gratuit, sans clé, 100 recherches par jour pour toute l'app) ; ajoute aussi à la base commune les fiches Open Food Facts, après les avoir relues à la source.
- `functions/send-reminders` : rappels par notification push (secrets lus via la fonction SQL `fc_push_secrets`).
