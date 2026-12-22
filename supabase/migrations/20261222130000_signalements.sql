-- =============================================================================
-- « Valeurs fausses » devient un ticket (demande d'Ilias, 22/12/2026).
--
-- Un signalement ne retire plus rien : le produit reste visible, et une ligne « a_verifier » arrive dans food_reports.
-- Pour la traiter, dans Supabase (Table Editor > food_reports) :
--   1. vérifier ou compléter good_kcal, good_protein, good_carbs, good_fat (valeurs pour 100 g) ;
--   2. passer status à « corrige » : les bonnes valeurs sont recopiées dans foods, donc chez tout le monde ;
--      ou à « rejete » : rien ne change.
-- =============================================================================

-- Les signalements ne masquent plus rien.
drop policy "foods readable by signed-in users" on public.foods;
create policy "foods readable by signed-in users" on public.foods for select to authenticated using (true);

alter table public.foods add column corrected_at timestamptz;
comment on column public.foods.corrected_at is 'Valeurs corrigées après un signalement : elles remplacent aussi les copies privées de l''app.';

alter table public.food_reports drop constraint food_reports_pkey;
alter table public.food_reports
  add column id bigint generated always as identity primary key,
  add column status text not null default 'a_verifier' check (status in ('a_verifier', 'corrige', 'rejete')),
  add column name text,
  add column kcal numeric(6,1), add column protein numeric(5,1), add column carbs numeric(5,1), add column fat numeric(5,1),
  add column good_kcal numeric(6,1) check (good_kcal between 0 and 950),
  add column good_protein numeric(5,1) check (good_protein between 0 and 100),
  add column good_carbs numeric(5,1) check (good_carbs between 0 and 100),
  add column good_fat numeric(5,1) check (good_fat between 0 and 100),
  add column closed_at timestamptz;
comment on table public.food_reports is 'Tickets « Valeurs fausses ». kcal… = valeurs signalées ; good_… = valeurs proposées, pour 100 g. Passer status à « corrige » les applique dans foods.';
-- un seul ticket ouvert par compte et par produit
create unique index food_reports_open_key on public.food_reports (barcode, user_id) where status = 'a_verifier';
create index food_reports_status_idx on public.food_reports (status, created_at);

-- signalements déjà reçus : complétés avec les valeurs du produit
update public.food_reports r set name = f.name, kcal = f.kcal, protein = f.protein, carbs = f.carbs, fat = f.fat
  from public.foods f where f.barcode = r.barcode;

drop function public.food_report(text);
create function public.food_report(p_barcode text, p_kcal numeric default null, p_protein numeric default null,
  p_carbs numeric default null, p_fat numeric default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $$
declare me uuid := auth.uid(); f public.foods; good boolean;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select * into f from public.foods where barcode = p_barcode;
  if f.id is null then return jsonb_build_object('ok', false, 'reason', 'absent'); end if;
  if (select count(*) from public.food_reports where user_id = me and created_at > now() - interval '1 day') >= 20 then
    return jsonb_build_object('ok', false, 'reason', 'quota');
  end if;
  -- valeurs proposées : les quatre, et possibles ; sinon le ticket part sans elles
  good := coalesce(p_kcal between 0 and 950 and p_protein between 0 and 100 and p_carbs between 0 and 100
    and p_fat between 0 and 100 and p_protein + p_carbs + p_fat <= 100, false);
  insert into public.food_reports (barcode, user_id, name, kcal, protein, carbs, fat, good_kcal, good_protein, good_carbs, good_fat)
    values (p_barcode, me, f.name, f.kcal, f.protein, f.carbs, f.fat,
      case when good then p_kcal end, case when good then p_protein end, case when good then p_carbs end, case when good then p_fat end)
  on conflict (barcode, user_id) where status = 'a_verifier' do nothing;
  if not found then return jsonb_build_object('ok', false, 'reason', 'deja'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Ticket corrigé : les bonnes valeurs vont dans la base commune.
create function public.food_report_close()
 returns trigger language plpgsql set search_path to ''
as $$
begin
  if new.status = old.status then return new; end if;
  new.closed_at := case when new.status = 'a_verifier' then null else now() end;
  if new.status = 'corrige' then
    if num_nulls(new.good_kcal, new.good_protein, new.good_carbs, new.good_fat) = 4 then
      raise exception 'Remplis au moins une bonne valeur (good_kcal, good_protein, good_carbs, good_fat) avant de passer le ticket à « corrige ».';
    end if;
    update public.foods set kcal = coalesce(new.good_kcal, kcal), protein = coalesce(new.good_protein, protein),
      carbs = coalesce(new.good_carbs, carbs), fat = coalesce(new.good_fat, fat), estimated = false, corrected_at = now()
      where barcode = new.barcode;
  end if;
  return new;
end $$;
create trigger food_report_close before update on public.food_reports for each row execute function public.food_report_close();

-- Saisie d'un produit scanné : comme avant, sans l'état « signalé ». Seuil : food_votes_needed().
create or replace function public.food_submit(p_barcode text, p_name text, p_kcal numeric, p_protein numeric, p_carbs numeric,
  p_fat numeric, p_serving numeric default null, p_unit text default null, p_confirm boolean default false)
 returns jsonb language plpgsql security definer set search_path to ''
as $$
declare
  me uuid := auth.uid(); mine public.food_votes; best public.food_votes;
  n integer; needed integer := public.food_votes_needed(); atw numeric;
begin
  if me is null then raise exception 'not authenticated'; end if;
  p_name := trim(left(p_name, 80));
  -- chiffres impossibles (alcool et polyols : le calcul 4/4/9 ne vaut pas)
  atw := 4 * p_protein + 4 * p_carbs + 9 * p_fat;
  if p_kcal is null or atw is null or p_kcal > 900
     or (public.food_key(p_name) !~ '\y(alcools?|alcoolisee?s?|bieres?|vins?|cidre|poire|whisky|vodka|rhum|gin|liqueur|champagne|cocktail|vinaigre|sans sucres?|sugar free|edulcorant|polyols?|maltitol|erythritol|xylitol|chewing gum|beer|wine)\y'
         and (p_kcal < (4 * p_protein + 9 * p_fat) * 0.75 - 15 or p_kcal > atw * 1.25 + 15 + 50)) then
    return jsonb_build_object('ok', false, 'reason', 'impossible');
  end if;
  perform pg_advisory_xact_lock(hashtext(p_barcode));
  if exists (select 1 from public.foods where barcode = p_barcode) then return jsonb_build_object('ok', true, 'shared', true); end if;
  if (select count(*) from public.food_votes where user_id = me and created_at > now() - interval '1 day') >= 100 then
    return jsonb_build_object('ok', false, 'reason', 'quota');
  end if;

  insert into public.food_votes (barcode, user_id, name, kcal, protein, carbs, fat, serving, unit)
    values (p_barcode, me, p_name, p_kcal, p_protein, p_carbs, p_fat, p_serving, p_unit)
  on conflict (barcode, user_id) do update set name = excluded.name, kcal = excluded.kcal, protein = excluded.protein,
    carbs = excluded.carbs, fat = excluded.fat, serving = excluded.serving, unit = excluded.unit, created_at = now()
    where p_confirm;
  select * into mine from public.food_votes where barcode = p_barcode and user_id = me;
  select count(*) into n from public.food_votes v where v.barcode = p_barcode and public.food_same(v, mine);
  if n < needed then return jsonb_build_object('ok', true, 'shared', false, 'votes', n, 'needed', needed); end if;

  -- nom et portion les plus fréquents parmi les saisies identiques
  select v.* into best from public.food_votes v where v.barcode = p_barcode and public.food_same(v, mine)
    order by count(*) over (partition by public.food_key(v.name)) desc, count(*) over (partition by v.serving) desc, v.created_at limit 1;
  insert into public.foods (name, name_key, barcode, source, kcal, protein, carbs, fat, serving, unit, created_by)
    values (best.name, left(left(public.food_key(best.name), 64) || ' #' || p_barcode, 80), p_barcode, 'scan',
      best.kcal, best.protein, best.carbs, best.fat, best.serving, best.unit, null);
  return jsonb_build_object('ok', true, 'shared', true, 'votes', n, 'needed', needed);
end $$;

-- Plus utilisés par l'app.
drop function public.food_status(text);
alter table public.foods drop column reported_at;

revoke execute on function public.food_report(text, numeric, numeric, numeric, numeric), public.food_report_close() from public, anon, authenticated;
grant execute on function public.food_report(text, numeric, numeric, numeric, numeric) to authenticated;
