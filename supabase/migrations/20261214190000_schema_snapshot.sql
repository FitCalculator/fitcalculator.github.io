-- =============================================================================
-- Fitcalculator : structure de la base Supabase (projet sjnzwlyqbrixtlrsyjmo)
-- Photo de la base en ligne prise le 14/12/2026 (catalogue Postgres lu directement).
--
-- Ce fichier ne contient QUE la structure : tables, contraintes, index, fonctions,
-- déclencheurs, droits et règles RLS. Aucune donnée d'utilisateur, aucune clé,
-- aucun secret. Les secrets (fc_cron_secret, fc_vapid_public, fc_vapid_private)
-- vivent dans Supabase Vault et ne sont référencés ici que par leur nom.
--
-- Sert à reconstruire la base à l'identique sur un projet Supabase vide
-- (SQL Editor ou `supabase db push`). Historique en ligne : 11 migrations
-- appliquées entre le 10/12 et le 11/12/2026, résumées ici en un seul fichier.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;   -- schéma pg_catalog sur Supabase

-- -----------------------------------------------------------------------------
-- Activation automatique du RLS sur toute nouvelle table de public
-- -----------------------------------------------------------------------------
create or replace function public.rls_auto_enable()
 returns event_trigger
 language plpgsql
 security definer
 set search_path to 'pg_catalog'
as $function$
declare
  cmd record;
  tbl name;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table','partitioned table')
  loop
     if cmd.schema_name is not null and cmd.schema_name in ('public') and cmd.schema_name not in ('pg_catalog','information_schema') and cmd.schema_name not like 'pg_toast%' and cmd.schema_name not like 'pg_temp%' then
      begin
        select c.relname into tbl from pg_catalog.pg_class c where c.oid = cmd.objid;
        execute format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      exception
        when others then
          raise log 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      end;
     else
        raise log 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     end if;
  end loop;
end;
$function$;

drop event trigger if exists ensure_rls;
create event trigger ensure_rls on ddl_command_end execute function public.rls_auto_enable();

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

-- Données de chaque compte (profil, journal, séances...), une ligne par document.
-- Chemin attendu : data/users/<user_id>/...
create table public.user_docs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  path text not null,
  coll text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_docs_pkey primary key (user_id, path),
  constraint user_docs_path_len check (char_length(path) >= 1 and char_length(path) <= 200),
  constraint user_docs_coll_len check (coll is null or char_length(coll) <= 100),
  constraint user_docs_data_size check (pg_column_size(data) <= 262144)
);
create index user_docs_coll_idx on public.user_docs (user_id, coll);

-- Base commune des aliments (valeurs pour 100 g).
create table public.foods (
  id uuid not null default gen_random_uuid() primary key,
  name text not null,
  name_key text not null,
  kcal numeric(6,1) not null,
  protein numeric(5,1) not null default 0,
  carbs numeric(5,1) not null default 0,
  fat numeric(5,1) not null default 0,
  state text,
  source text not null default 'user',
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  barcode text,
  constraint foods_name_check check (char_length(name) >= 2 and char_length(name) <= 80),
  constraint foods_name_key_check check (char_length(name_key) >= 1 and char_length(name_key) <= 80),
  constraint foods_name_key_key unique (name_key),
  constraint foods_kcal_check check (kcal >= 0 and kcal <= 950),
  constraint foods_protein_check check (protein >= 0 and protein <= 100),
  constraint foods_carbs_check check (carbs >= 0 and carbs <= 100),
  constraint foods_fat_check check (fat >= 0 and fat <= 100),
  constraint foods_macros_le_100 check (protein + carbs + fat <= 100),
  constraint foods_state_check check (state = any (array['cru', 'cuit'])),
  constraint foods_source_check check (source = any (array['base', 'user', 'ia', 'scan'])),
  constraint foods_barcode_format check (barcode is null or barcode ~ '^[0-9]{8,14}$')
);
comment on table public.foods is 'Base commune des aliments (valeurs pour 100 g), lisible par tous les comptes connectés.';
create unique index foods_barcode_key on public.foods (barcode) where barcode is not null;
create index foods_created_by_idx on public.foods (created_by);
create index foods_created_by_at_idx on public.foods (created_by, created_at);

-- Abonnements aux notifications push (un par appareil).
create table public.push_subscriptions (
  endpoint text not null primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  sub jsonb not null,
  tz text,
  created_at timestamptz not null default now(),
  last_ok timestamptz,
  constraint push_endpoint_https check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  constraint push_sub_size check (pg_column_size(sub) <= 4096),
  constraint push_tz_len check (tz is null or char_length(tz) <= 64)
);
create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

-- Rappels déjà envoyés (anti-doublon, réservé au serveur).
create table public.push_sent (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, day, key)
);

-- Comptes administrateurs de l'app.
create table public.app_admins (
  user_id uuid not null primary key references auth.users(id) on delete cascade
);

-- Erreurs JavaScript remontées par l'app.
create table public.app_errors (
  id bigserial primary key,
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  message text not null,
  stack text,
  url text,
  ua text,
  version text,
  created_at timestamptz not null default now(),
  notified boolean not null default false,
  constraint app_errors_url_len check (url is null or char_length(url) <= 1000),
  constraint app_errors_ua_len check (ua is null or char_length(ua) <= 500),
  constraint app_errors_version_len check (version is null or char_length(version) <= 40)
);
create index app_errors_created_at_idx on public.app_errors (created_at desc);
create index app_errors_user_at_idx on public.app_errors (user_id, created_at);

-- Compteur quotidien du coach IA (réservé au serveur).
create table public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default current_date,
  n integer not null default 0,
  primary key (user_id, day)
);

-- -----------------------------------------------------------------------------
-- Fonctions et déclencheurs
-- -----------------------------------------------------------------------------

-- Limites par compte (anti-abus). Ne s'applique pas au serveur (auth.uid() nul).
create or replace function public.fc_enforce_quota()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare n int;
begin
  if auth.uid() is null then return new; end if;   -- serveur, sauvegardes, admin
  if tg_table_name = 'user_docs' then
    select count(*) into n from public.user_docs where user_id = new.user_id;
    if n >= 5000 then raise exception 'quota: trop de documents pour ce compte' using errcode = 'P0001'; end if;
  elsif tg_table_name = 'foods' then
    select count(*) into n from public.foods where created_by = new.created_by and created_at > now() - interval '1 day';
    if n >= 100 then raise exception 'quota: trop d''aliments ajoutés aujourd''hui' using errcode = 'P0001'; end if;
  elsif tg_table_name = 'app_errors' then
    select count(*) into n from public.app_errors where user_id = new.user_id and created_at > now() - interval '1 day';
    if n >= 50 then return null; end if;              -- on ignore silencieusement
  elsif tg_table_name = 'push_subscriptions' then
    select count(*) into n from public.push_subscriptions where user_id = new.user_id;
    if n >= 10 then raise exception 'quota: trop d''appareils abonnés' using errcode = 'P0001'; end if;
  end if;
  return new;
end $function$;

create trigger fc_quota before insert on public.user_docs for each row execute function public.fc_enforce_quota();
create trigger fc_quota before insert on public.foods for each row execute function public.fc_enforce_quota();
create trigger fc_quota before insert on public.app_errors for each row execute function public.fc_enforce_quota();
create trigger fc_quota before insert on public.push_subscriptions for each row execute function public.fc_enforce_quota();

-- Un compte ne peut pas changer l'auteur ni la date de création d'un aliment.
create or replace function public.fc_lock_columns()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  if auth.uid() is not null then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end $function$;

create trigger fc_lock before update on public.foods for each row execute function public.fc_lock_columns();

-- Quota du coach IA : appelée par l'Edge Function "ai" avec la clé serveur.
create or replace function public.ai_take_quota(p_user uuid, p_limit integer)
 returns boolean
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v int;
begin
  insert into public.ai_usage(user_id, day, n) values (p_user, current_date, 1)
  on conflict (user_id, day) do update set n = public.ai_usage.n + 1
  returning n into v;
  return v <= p_limit;
end $function$;

-- Secrets des notifications push (Vault), lus par l'Edge Function "send-reminders".
create or replace function public.fc_push_secrets()
 returns jsonb
 language sql
 security definer
 set search_path to ''
as $function$
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb) from vault.decrypted_secrets where name like 'fc\_%';
$function$;

-- Suppression de son propre compte (bouton dans l'app).
create or replace function public.delete_my_account()
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  delete from backup.user_docs_snap where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
end;
$function$;

-- -----------------------------------------------------------------------------
-- Droits (rien pour anon : il faut être connecté)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select, insert, update, delete on public.user_docs to authenticated;
grant select, insert, update, delete on public.foods to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert on public.app_errors to authenticated;
grant usage, select on sequence public.app_errors_id_seq to authenticated;
grant select on public.app_admins to authenticated;
-- push_sent et ai_usage : aucun droit pour les comptes, seul le serveur y accède.

revoke execute on function public.ai_take_quota(uuid, integer) from public, anon, authenticated;
revoke execute on function public.fc_push_secrets() from public, anon, authenticated;
revoke execute on function public.fc_enforce_quota() from public, anon, authenticated;
revoke execute on function public.fc_lock_columns() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.ai_take_quota(uuid, integer) to service_role;
grant execute on function public.fc_push_secrets() to service_role;

-- -----------------------------------------------------------------------------
-- Règles d'accès (RLS)
-- -----------------------------------------------------------------------------
alter table public.user_docs enable row level security;
alter table public.foods enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_sent enable row level security;
alter table public.app_admins enable row level security;
alter table public.app_errors enable row level security;
alter table public.ai_usage enable row level security;

-- user_docs : chaque compte ne voit et ne modifie que ses propres documents.
create policy "own docs select" on public.user_docs for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own docs insert" on public.user_docs for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own docs update" on public.user_docs for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own docs delete" on public.user_docs for delete to authenticated
  using ((select auth.uid()) = user_id);

-- foods : lecture pour tout compte connecté ; ajout et modification seulement des
-- produits scannés (code-barres) par leur auteur. Les aliments "base" / "ia" / "user"
-- ne sont écrits que par le serveur.
create policy "foods readable by signed-in users" on public.foods for select to authenticated
  using (true);
create policy "signed-in users add scanned foods" on public.foods for insert to authenticated
  with check (created_by = (select auth.uid()) and source = 'scan' and barcode is not null);
create policy "authors update their foods" on public.foods for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()) and source = 'scan' and barcode is not null);
create policy "authors delete their foods" on public.foods for delete to authenticated
  using (created_by = (select auth.uid()));

-- push_subscriptions : chacun gère ses propres appareils.
create policy "own subscriptions" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- app_admins : un compte peut seulement savoir s'il est lui-même admin.
create policy "admin sees self" on public.app_admins for select to authenticated
  using (user_id = (select auth.uid()));

-- app_errors : chacun signale ses erreurs ; seuls les admins les lisent.
create policy "report own errors" on public.app_errors for insert to authenticated
  with check (user_id = (select auth.uid()) and length(message) < 2000
              and coalesce(length(stack), 0) < 8000 and notified = false);
create policy "admins read errors" on public.app_errors for select to authenticated
  using (exists (select 1 from public.app_admins a where a.user_id = (select auth.uid())));

-- push_sent, ai_usage : RLS activé sans règle = fermé à tous les comptes (voulu).

-- -----------------------------------------------------------------------------
-- Sauvegardes quotidiennes (schéma privé "backup", non exposé par l'API)
-- -----------------------------------------------------------------------------
create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;

create table backup.user_docs_snap (
  snap_date date not null,
  user_id uuid,
  path text not null,
  coll text,
  data jsonb,
  updated_at timestamptz,
  constraint user_docs_snap_pkey primary key (snap_date, path)
);

create table backup.foods_snap (
  snap_date date not null,
  row jsonb not null
);
create index foods_snap_snap_date_idx on backup.foods_snap (snap_date);

-- Copie incrémentale : seuls les documents modifiés depuis la dernière copie.
create or replace function backup.take_snapshot()
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  delete from backup.user_docs_snap where snap_date = current_date;
  insert into backup.user_docs_snap
    select current_date, d.user_id, d.path, d.coll, d.data, d.updated_at
    from public.user_docs d
    where not exists (
      select 1 from backup.user_docs_snap s
      where s.path = d.path and s.updated_at is not distinct from d.updated_at
    );
  delete from backup.foods_snap where snap_date = current_date;
  insert into backup.foods_snap select current_date, to_jsonb(f) from public.foods f;
  -- au-delà de 14 jours : on ne garde une ancienne copie que si c'est la seule version d'un document
  delete from backup.user_docs_snap s
    where s.snap_date < current_date - 14
      and exists (select 1 from backup.user_docs_snap n where n.path = s.path and n.snap_date > s.snap_date and n.snap_date <= current_date - 14);
  delete from backup.foods_snap where snap_date < current_date - 14;
end;
$function$;

-- État des documents à une date donnée (restauration manuelle).
create or replace function backup.state_at(d date, uid uuid default null)
 returns table(path text, user_id uuid, data jsonb, updated_at timestamptz)
 language sql
 security definer
 set search_path to ''
as $function$
  select distinct on (s.path) s.path, s.user_id, s.data, s.updated_at
  from backup.user_docs_snap s
  where s.snap_date <= d and (uid is null or s.user_id = uid)
  order by s.path, s.snap_date desc;
$function$;

revoke execute on function backup.take_snapshot() from public;
revoke execute on function backup.state_at(date, uuid) from public;

-- -----------------------------------------------------------------------------
-- Tâches planifiées (pg_cron)
-- -----------------------------------------------------------------------------
-- Prérequis : créer dans Vault les secrets fc_cron_secret (valeur aléatoire, relue
-- par send-reminders via fc_push_secrets), fc_vapid_public et fc_vapid_private
-- (clés VAPID des notifications push). Ne jamais les écrire ici.

select cron.schedule('fc-daily-backup', '30 3 * * *', $$select backup.take_snapshot()$$);

select cron.schedule('fc-reminders', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://sjnzwlyqbrixtlrsyjmo.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'fc_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000);
$$);
