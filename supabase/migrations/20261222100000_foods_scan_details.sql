-- Base commune : garder aussi la portion et les fibres des produits scannés,
-- et signaler les macros complétées par l'IA (étiquette absente ou incohérente).
-- Ajout de colonnes seulement : les lignes existantes et les règles RLS ne changent pas.
alter table public.foods
  add column if not exists fiber numeric(5,1),
  add column if not exists serving numeric(6,1),
  add column if not exists estimated boolean not null default false;
alter table public.foods
  add constraint foods_fiber_check check (fiber is null or (fiber >= 0 and fiber <= 100)),
  add constraint foods_serving_check check (serving is null or (serving > 0 and serving <= 2000));
comment on column public.foods.serving is 'Portion ou dose indiquée sur le paquet, en grammes.';
comment on column public.foods.estimated is 'Vrai si les macros ont été complétées ou corrigées par l''IA.';
