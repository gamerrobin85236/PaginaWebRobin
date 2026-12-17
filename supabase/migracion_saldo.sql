-- Saldo del cliente (monedero). Ejecutar en Supabase → SQL Editor, en este orden: PARTE 1, 2, 3, 4, 5.
-- El saldo = suma de movimientos. Solo el servidor escribe movimientos; el cliente solo lee los suyos.

-- PARTE 1: tablas
create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  amount bigint not null check (amount <> 0),
  kind text not null check (kind in ('recarga', 'compra', 'ajuste')),
  ref text,
  order_id uuid references public.orders (id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists wallet_tx_ref_uidx on public.wallet_transactions (kind, ref) where ref is not null;
create index if not exists wallet_tx_user_idx on public.wallet_transactions (user_id, created_at desc);
alter table public.wallet_transactions enable row level security;
drop policy if exists "wallet_tx_own_read" on public.wallet_transactions;
create policy "wallet_tx_own_read" on public.wallet_transactions for select using (user_id = auth.uid());
revoke insert, update, delete on public.wallet_transactions from anon, authenticated;

create table if not exists public.wallet_topups (
  reference text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  amount bigint not null check (amount between 10000 and 1000000),
  status text not null default 'pendiente' check (status in ('pendiente', 'aprobado', 'cancelado')),
  created_at timestamptz not null default now()
);
alter table public.wallet_topups enable row level security;
revoke all on public.wallet_topups from anon, authenticated;

-- PARTE 2: saldo de un usuario
create or replace function public.wallet_balance(p_user uuid) returns bigint
language sql security definer set search_path = public as $$
  select coalesce(sum(amount), 0)::bigint from public.wallet_transactions where user_id = p_user
$$;

-- PARTE 3: pagar un pedido con saldo (todo o nada, sin dobles cobros)
create or replace function public.pay_order_with_wallet(p_ref text, p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  cost bigint;
  bal bigint;
begin
  select * into o from public.orders where public_ref = p_ref for update;
  if not found then return 'not_found'; end if;
  if o.status <> 'pendiente' then return 'ignored:' || o.status; end if;
  cost := round(o.total)::bigint;
  if cost <= 0 then return 'invalid'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || p_user::text));
  select coalesce(sum(amount), 0) into bal from public.wallet_transactions where user_id = p_user;
  if bal < cost then return 'insufficient'; end if;
  insert into public.wallet_transactions (user_id, amount, kind, ref, order_id, note)
    values (p_user, -cost, 'compra', p_ref, o.id, 'Pago del pedido ' || p_ref);
  update public.orders set status = 'pagado', paid_at = now(), payment_reference = 'SALDO' where id = o.id;
  return public.deliver_order(o.id);
end;
$$;

-- PARTE 4: acreditar una recarga cuando Wompi la aprueba
create or replace function public.apply_topup(p_ref text, p_tx text, p_status text, p_amount_cents bigint) returns text
language plpgsql security definer set search_path = public as $$
declare
  t public.wallet_topups%rowtype;
begin
  select * into t from public.wallet_topups where reference = p_ref for update;
  if not found then return 'not_found'; end if;
  if p_status = 'APPROVED' and t.status = 'pendiente' then
    if p_amount_cents <> t.amount * 100 then return 'amount_mismatch'; end if;
    perform pg_advisory_xact_lock(hashtext('wallet:' || t.user_id::text));
    insert into public.wallet_transactions (user_id, amount, kind, ref, note)
      values (t.user_id, t.amount, 'recarga', p_ref, 'Recarga de saldo')
      on conflict (kind, ref) where ref is not null do nothing;
    update public.wallet_topups set status = 'aprobado' where reference = p_ref;
    return 'acreditado';
  elsif p_status in ('DECLINED', 'VOIDED', 'ERROR') and t.status = 'pendiente' then
    update public.wallet_topups set status = 'cancelado' where reference = p_ref;
    return 'cancelled';
  end if;
  return 'ignored:' || t.status;
end;
$$;

-- PARTE 5: ajuste manual del administrador (sumar o restar) y permisos
create or replace function public.wallet_adjust(p_email text, p_amount bigint, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid;
  bal bigint;
begin
  if p_amount = 0 then return 'invalid'; end if;
  select id into uid from auth.users where lower(email) = lower(p_email) limit 1;
  if uid is null then return 'no_user'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
  select coalesce(sum(amount), 0) into bal from public.wallet_transactions where user_id = uid;
  if bal + p_amount < 0 then return 'insufficient'; end if;
  insert into public.wallet_transactions (user_id, amount, kind, note)
    values (uid, p_amount, 'ajuste', left(coalesce(p_note, ''), 200));
  return 'ok';
end;
$$;

revoke all on function public.wallet_balance(uuid) from public, anon, authenticated;
revoke all on function public.pay_order_with_wallet(text, uuid) from public, anon, authenticated;
revoke all on function public.apply_topup(text, text, text, bigint) from public, anon, authenticated;
revoke all on function public.wallet_adjust(text, bigint, text) from public, anon, authenticated;
grant execute on function public.wallet_balance(uuid) to service_role;
grant execute on function public.pay_order_with_wallet(text, uuid) to service_role;
grant execute on function public.apply_topup(text, text, text, bigint) to service_role;
grant execute on function public.wallet_adjust(text, bigint, text) to service_role;
