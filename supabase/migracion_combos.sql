-- Sección "Combos" (paquetes de juegos por plataforma). Ejecutar una vez en Supabase → SQL Editor.
alter table public.sections drop constraint if exists sections_kind_check;
alter table public.sections add constraint sections_kind_check
  check (kind in ('digital', 'physical', 'streaming', 'subscription', 'combo', 'generic'));

insert into public.sections (slug, name, description, icon, kind, position)
select 'combos', 'Combos de Juegos', 'Paquetes de juegos con precio especial, por plataforma.', 'layers', 'combo',
       coalesce(max(position), 0) + 1
from public.sections
on conflict (slug) do update set kind = 'combo';
