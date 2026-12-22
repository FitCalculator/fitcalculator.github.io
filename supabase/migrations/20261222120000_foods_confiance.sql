-- =============================================================================
-- Confiance dans la base commune (demande d'Ilias, 22/12/2026).
--
-- 1. Un produit saisi à la main reste privé à son auteur. Chaque saisie compte pour une voix par compte ;
--    le produit rejoint la base commune quand assez de comptes différents ont saisi les mêmes valeurs.
-- 2. Les chiffres impossibles sont refusés.
-- 3. Un signalement « Valeurs fausses » retire le produit jusqu'à une nouvelle vérification.
-- 4. Plus aucun compte n'écrit directement dans foods : les fiches Open Food Facts passent par la fonction
--    code-barres, qui les relit à la source, et les saisies par food_submit.
-- =============================================================================

-- LE SEUIL SE CHANGE ICI, et nulle part ailleurs (l'app le lit par food_status).
create or replace function public.food_votes_needed()
 returns integer language sql immutable set search_path to ''
as $$ select 10 $$;

alter table public.foods add column if not exists reported_at timestamptz;
comment on column public.foods.reported_at is 'Signalé « valeurs fausses » : invisible pour tous jusqu''à une nouvelle vérification.';

create table public.food_votes (
  barcode text not null check (barcode ~ '^[0-9]{8,14}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  kcal numeric(6,1) not null check (kcal between 0 and 950),
  protein numeric(5,1) not null check (protein between 0 and 100),
  carbs numeric(5,1) not null check (carbs between 0 and 100),
  fat numeric(5,1) not null check (fat between 0 and 100),
  serving numeric(6,1) check (serving is null or (serving > 0 and serving <= 2000)),
  unit text check (unit is null or unit = 'gelule'),
  created_at timestamptz not null default now(),
  primary key (barcode, user_id),
  check (protein + carbs + fat <= 100)
);
create index food_votes_user_idx on public.food_votes (user_id, created_at);

create table public.food_reports (
  barcode text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (barcode, user_id)
);
create index food_reports_user_idx on public.food_reports (user_id, created_at);

-- Tables fermées : tout passe par les fonctions ci-dessous (saisies privées, une voix par compte).
alter table public.food_votes enable row level security;
alter table public.food_reports enable row level security;
revoke all on public.food_votes, public.food_reports from anon, authenticated;

drop policy "signed-in users add scanned foods" on public.foods;
drop policy "authors update their foods" on public.foods;
drop policy "authors delete their foods" on public.foods;
revoke insert, update, delete on public.foods from authenticated;
drop policy "foods readable by signed-in users" on public.foods;
create policy "foods readable by signed-in users" on public.foods for select to authenticated
  using (reported_at is null);

-- Nom comparable : sans accents, majuscules ni ponctuation.
create or replace function public.food_key(t text)
 returns text language sql immutable set search_path to ''
as $$ select trim(regexp_replace(translate(lower(coalesce(t, '')), 'àâäáãéèêëíîïìóôöòõúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9%]+', ' ', 'g')) $$;

-- Deux saisies disent-elles la même chose ? Macros égales aux arrondis près, et un nom proche.
create or replace function public.food_same(a public.food_votes, b public.food_votes)
 returns boolean language sql immutable set search_path to ''
as $$
  select a.unit is not distinct from b.unit
    and abs(a.kcal - b.kcal) <= greatest(5, 0.03 * greatest(a.kcal, b.kcal))
    and abs(a.protein - b.protein) <= 1 and abs(a.carbs - b.carbs) <= 1 and abs(a.fat - b.fat) <= 1
    and (public.food_key(a.name) = public.food_key(b.name)
      or (select count(*) from (
            select w from unnest(string_to_array(public.food_key(a.name), ' ')) w where char_length(w) >= 3
            intersect
            select w from unnest(string_to_array(public.food_key(b.name), ' ')) w where char_length(w) >= 3) x)
         -- sans macros (gélules, créatine), seul le nom distingue deux produits : on demande deux mots communs
         >= case when a.kcal + a.protein + a.carbs + a.fat = 0 then 2 else 1 end)
$$;

-- Où en est un code : jamais les valeurs des autres, seulement un nombre.
create or replace function public.food_status(p_barcode text)
 returns jsonb language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object(
    'needed', public.food_votes_needed(),
    'reported', exists (select 1 from public.foods f where f.barcode = p_barcode and f.reported_at is not null),
    -- le plus grand groupe de saisies identiques
    'votes', (with v as (select x from public.food_votes x where x.barcode = p_barcode
        and x.created_at > coalesce((select f.reported_at from public.foods f where f.barcode = p_barcode), '-infinity'))
      select coalesce(max(n), 0) from (select count(*) n from v a join v b on public.food_same(a.x, b.x) group by (a.x).user_id) g))
  where auth.uid() is not null
$$;

-- Saisie d'un produit scanné. p_confirm : la personne vient de le saisir (faux = simple renvoi au démarrage,
-- qui ne rajeunit pas une ancienne voix après un signalement).
create or replace function public.food_submit(p_barcode text, p_name text, p_kcal numeric, p_protein numeric, p_carbs numeric,
  p_fat numeric, p_serving numeric default null, p_unit text default null, p_confirm boolean default false)
 returns jsonb language plpgsql security definer set search_path to ''
as $$
declare
  me uuid := auth.uid(); mine public.food_votes; known public.foods; best public.food_votes;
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
  select * into known from public.foods where barcode = p_barcode;
  if known.id is not null and known.reported_at is null then return jsonb_build_object('ok', true, 'shared', true); end if;
  if (select count(*) from public.food_votes where user_id = me and created_at > now() - interval '1 day') >= 100 then
    return jsonb_build_object('ok', false, 'reason', 'quota');
  end if;

  insert into public.food_votes (barcode, user_id, name, kcal, protein, carbs, fat, serving, unit)
    values (p_barcode, me, p_name, p_kcal, p_protein, p_carbs, p_fat, p_serving, p_unit)
  on conflict (barcode, user_id) do update set name = excluded.name, kcal = excluded.kcal, protein = excluded.protein,
    carbs = excluded.carbs, fat = excluded.fat, serving = excluded.serving, unit = excluded.unit, created_at = now()
    where p_confirm;
  select * into mine from public.food_votes where barcode = p_barcode and user_id = me;
  if known.reported_at is not null and mine.created_at <= known.reported_at then
    return jsonb_build_object('ok', true, 'shared', false, 'votes', 0, 'needed', needed);
  end if;

  select count(*) into n from public.food_votes v
    where v.barcode = p_barcode and v.created_at > coalesce(known.reported_at, '-infinity') and public.food_same(v, mine);
  if n < needed then return jsonb_build_object('ok', true, 'shared', false, 'votes', n, 'needed', needed); end if;

  -- nom et portion les plus fréquents parmi les saisies identiques
  select v.* into best from public.food_votes v
    where v.barcode = p_barcode and v.created_at > coalesce(known.reported_at, '-infinity') and public.food_same(v, mine)
    order by count(*) over (partition by public.food_key(v.name)) desc, count(*) over (partition by v.serving) desc, v.created_at limit 1;
  insert into public.foods (name, name_key, barcode, source, kcal, protein, carbs, fat, serving, unit, created_by)
    values (best.name, left(left(public.food_key(best.name), 64) || ' #' || p_barcode, 80), p_barcode, 'scan',
      best.kcal, best.protein, best.carbs, best.fat, best.serving, best.unit, null)
  on conflict (barcode) where barcode is not null do update set name = excluded.name, name_key = excluded.name_key,
    kcal = excluded.kcal, protein = excluded.protein, carbs = excluded.carbs, fat = excluded.fat, fiber = null,
    serving = excluded.serving, unit = excluded.unit, estimated = false, reported_at = null;
  return jsonb_build_object('ok', true, 'shared', true, 'votes', n, 'needed', needed);
end $$;

-- « Valeurs fausses » : une fois par compte et par produit, 5 par jour au plus.
create or replace function public.food_report(p_barcode text)
 returns jsonb language plpgsql security definer set search_path to ''
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  perform pg_advisory_xact_lock(hashtext(p_barcode));
  if not exists (select 1 from public.foods where barcode = p_barcode and reported_at is null) then
    return jsonb_build_object('ok', false, 'reason', 'absent');
  end if;
  if exists (select 1 from public.food_reports where barcode = p_barcode and user_id = me) then
    return jsonb_build_object('ok', false, 'reason', 'deja');
  end if;
  if (select count(*) from public.food_reports where user_id = me and created_at > now() - interval '1 day') >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'quota');
  end if;
  insert into public.food_reports (barcode, user_id) values (p_barcode, me);
  update public.foods set reported_at = clock_timestamp() where barcode = p_barcode;
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function public.food_votes_needed(), public.food_key(text), public.food_same(public.food_votes, public.food_votes),
  public.food_status(text), public.food_submit(text, text, numeric, numeric, numeric, numeric, numeric, text, boolean),
  public.food_report(text) from public, anon, authenticated;
grant execute on function public.food_status(text), public.food_submit(text, text, numeric, numeric, numeric, numeric, numeric, text, boolean),
  public.food_report(text) to authenticated;
