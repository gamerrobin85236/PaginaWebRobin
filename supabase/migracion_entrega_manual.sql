-- Datos de acceso que Robin envía a mano desde el panel (streaming, suscripciones...).
-- Ejecutar una vez en Supabase → SQL Editor.
create table if not exists public.manual_deliveries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  order_item_id uuid not null references public.order_items (id) on delete cascade,
  login text not null,
  secret text not null,
  verification_code text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  constraint manual_deliveries_limits check (
    char_length(login) between 1 and 200
    and char_length(secret) between 1 and 200
    and char_length(verification_code) <= 500
    and char_length(notes) <= 1000
  )
);
create index if not exists manual_deliveries_order_idx on public.manual_deliveries (order_id);

alter table public.manual_deliveries enable row level security;
drop policy if exists "manual_deliveries_admin_all" on public.manual_deliveries;
create policy "manual_deliveries_admin_all" on public.manual_deliveries
  for all using (public.is_admin()) with check (public.is_admin());
revoke all on public.manual_deliveries from anon;
