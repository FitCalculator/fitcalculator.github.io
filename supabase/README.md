# Fonctions serveur Supabase

Copie de sauvegarde des Edge Functions déployées sur Supabase (elles ne sont pas exécutées par GitHub Pages).

- `functions/ai` : coach IA (Mistral). La clé `MISTRAL_API_KEY` est un secret Supabase, jamais dans ce dépôt. Modèle choisi via le secret `MISTRAL_MODEL`, quota quotidien via `AI_DAILY_LIMIT`.
- `functions/send-reminders` : rappels par notification push (secrets lus via la fonction SQL `fc_push_secrets`).
