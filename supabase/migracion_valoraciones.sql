-- Comentarios globales (de la tienda) y estrellas por producto. Ejecutar en Supabase → SQL Editor.
alter table public.comments alter column product_id drop not null;

create table if not exists public.ratings (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  created_at timestamptz not null default now(),
  unique (product_id, user_id)
);
create index if not exists ratings_product_idx on public.ratings (product_id);
alter table public.ratings enable row level security;
drop policy if exists "ratings_read" on public.ratings;
create policy "ratings_read" on public.ratings for select using (true);
drop policy if exists "ratings_delete" on public.ratings;
create policy "ratings_delete" on public.ratings for delete using (public.is_admin() or user_id = auth.uid());
revoke insert, update on public.ratings from anon, authenticated;
