-- Compléments en gélules ou comprimés : la dose (serving) se compte en gélules, pas en grammes.
-- Ajout d'une colonne seulement ; vide = grammes, comme toutes les lignes existantes.
alter table public.foods add column if not exists unit text;
alter table public.foods add constraint foods_unit_check check (unit is null or unit = 'gelule');
comment on column public.foods.unit is 'Unité de serving : vide = grammes, gelule = nombre de gélules ou comprimés.';
