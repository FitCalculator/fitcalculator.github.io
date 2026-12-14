-- =============================================================================
-- Correctif : un compte ne peut plus écrire un document sous le chemin d'un autre.
--
-- Problème trouvé le 14/12/2026 : les règles RLS vérifiaient seulement user_id, pas
-- le chemin. Un compte pouvait donc créer chez lui un document nommé
-- "data/users/<id d'un autre>/lists/meta/profile". Il ne lisait rien chez l'autre,
-- mais la sauvegarde de nuit (clé snap_date + path, sans user_id) tombait alors en
-- erreur de doublon : plus aucune sauvegarde pour personne.
--
-- 1. Le chemin et la collection doivent commencer par data/users/<user_id>/.
--    (Les 20 documents existants respectent déjà cette forme, vérifié le 14/12.)
-- 2. Les sauvegardes distinguent aussi les comptes (user_id dans la clé).
-- =============================================================================

alter table public.user_docs
  add constraint user_docs_path_owner
  check (path like 'data/users/' || user_id::text || '/%'
         and (coll = 'data/users/' || user_id::text
              or coll like 'data/users/' || user_id::text || '/%'));

delete from backup.user_docs_snap where user_id is null;
alter table backup.user_docs_snap alter column user_id set not null;
alter table backup.user_docs_snap drop constraint user_docs_snap_pkey;
alter table backup.user_docs_snap add constraint user_docs_snap_pkey primary key (snap_date, user_id, path);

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
      where s.user_id = d.user_id and s.path = d.path and s.updated_at is not distinct from d.updated_at
    );
  delete from backup.foods_snap where snap_date = current_date;
  insert into backup.foods_snap select current_date, to_jsonb(f) from public.foods f;
  -- au-delà de 14 jours : on ne garde une ancienne copie que si c'est la seule version d'un document
  delete from backup.user_docs_snap s
    where s.snap_date < current_date - 14
      and exists (select 1 from backup.user_docs_snap n
                  where n.user_id = s.user_id and n.path = s.path
                    and n.snap_date > s.snap_date and n.snap_date <= current_date - 14);
  delete from backup.foods_snap where snap_date < current_date - 14;
end;
$function$;

create or replace function backup.state_at(d date, uid uuid default null)
 returns table(path text, user_id uuid, data jsonb, updated_at timestamptz)
 language sql
 security definer
 set search_path to ''
as $function$
  select distinct on (s.user_id, s.path) s.path, s.user_id, s.data, s.updated_at
  from backup.user_docs_snap s
  where s.snap_date <= d and (uid is null or s.user_id = uid)
  order by s.user_id, s.path, s.snap_date desc;
$function$;

revoke execute on function backup.take_snapshot() from public;
revoke execute on function backup.state_at(date, uuid) from public;
