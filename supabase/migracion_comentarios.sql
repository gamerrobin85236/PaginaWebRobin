-- Comentarios de clientes en los productos. Ejecutar una vez en Supabase → SQL Editor.
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  author_name text not null,
  body text not null check (char_length(body) between 3 and 500),
  created_at timestamptz not null default now()
);
create index if not exists comments_product_idx on public.comments (product_id, created_at desc);
create index if not exists comments_user_idx on public.comments (user_id, created_at desc);

alter table public.comments enable row level security;
-- Todos pueden leer. Solo el administrador (o el dueño del comentario) puede borrar.
-- Nadie puede escribir desde el navegador: los comentarios nuevos pasan por el servidor, que aplica el anti-spam.
drop policy if exists "comments_read" on public.comments;
create policy "comments_read" on public.comments for select using (true);
drop policy if exists "comments_delete" on public.comments;
create policy "comments_delete" on public.comments for delete using (public.is_admin() or user_id = auth.uid());
revoke insert, update on public.comments from anon, authenticated;
