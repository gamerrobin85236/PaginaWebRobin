-- Cashback 0,5% y pago parcial con saldo. Ejecutar en Supabase → SQL Editor, en este orden: PARTE 1, 2, 3.
-- Requiere haber ejecutado antes migracion_saldo.sql.

-- PARTE 1: nuevos tipos de movimiento y columna con el saldo usado en cada pedido
alter table public.wallet_transactions drop constraint if exists wallet_transactions_kind_check;
alter table public.wallet_transactions add constraint wallet_transactions_kind_check
  check (kind in ('recarga', 'compra', 'ajuste', 'cashback', 'reembolso'));
alter table public.orders add column if not exists wallet_used bigint not null default 0;

-- PARTE 2: dar el cashback (solo pedidos pagados de clientes con sesión; una sola vez por pedido)
create or replace function public.grant_cashback(p_ref text) returns text
language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  amt bigint;
begin
  select * into o from public.orders where public_ref = p_ref;
  if not found or o.customer_id is null then return 'skip'; end if;
  if o.status not in ('pagado', 'enviado', 'entregado') then return 'skip'; end if;
  if o.payment_reference = 'SALDO' then return 'skip'; end if;
  amt := floor(o.total * 0.005)::bigint;
  if amt <= 0 then return 'skip'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || o.customer_id::text));
  insert into public.wallet_transactions (user_id, amount, kind, ref, order_id, note)
    values (o.customer_id, amt, 'cashback', p_ref, o.id, 'Cashback 0,5% del pedido ' || p_ref)
    on conflict (kind, ref) where ref is not null do nothing;
  return 'ok';
end;
$$;

-- PARTE 3: pago parcial con saldo (reservar el saldo al crear el pedido y devolverlo si no se paga)
create or replace function public.wallet_reserve(p_ref text, p_user uuid, p_amount bigint) returns text
language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  bal bigint;
begin
  select * into o from public.orders where public_ref = p_ref for update;
  if not found then return 'not_found'; end if;
  if o.status <> 'pendiente' or o.wallet_used > 0 then return 'ignored'; end if;
  if p_amount <= 0 or p_amount >= o.total then return 'invalid'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || p_user::text));
  select coalesce(sum(amount), 0) into bal from public.wallet_transactions where user_id = p_user;
  if bal < p_amount then return 'insufficient'; end if;
  insert into public.wallet_transactions (user_id, amount, kind, ref, order_id, note)
    values (p_user, -p_amount, 'compra', p_ref, o.id, 'Saldo usado en el pedido ' || p_ref);
  update public.orders set wallet_used = p_amount, total = total - p_amount, customer_id = p_user where id = o.id;
  return 'ok';
end;
$$;

create or replace function public.wallet_refund(p_ref text) returns text
language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
begin
  select * into o from public.orders where public_ref = p_ref;
  if not found or o.wallet_used <= 0 or o.customer_id is null then return 'skip'; end if;
  if o.status <> 'cancelado' then return 'skip'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || o.customer_id::text));
  insert into public.wallet_transactions (user_id, amount, kind, ref, order_id, note)
    values (o.customer_id, o.wallet_used, 'reembolso', p_ref, o.id, 'Saldo devuelto del pedido ' || p_ref)
    on conflict (kind, ref) where ref is not null do nothing;
  return 'ok';
end;
$$;

-- Pedidos con saldo reservado que nadie pagó en 3 horas: se cancelan y el saldo vuelve al cliente.
create or replace function public.wallet_refund_stale(p_user uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select public_ref from public.orders
    where customer_id = p_user and status = 'pendiente' and wallet_used > 0
      and created_at < now() - interval '3 hours'
  loop
    update public.orders set status = 'cancelado' where public_ref = r.public_ref and status = 'pendiente';
    perform public.wallet_refund(r.public_ref);
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public.grant_cashback(text) from public, anon, authenticated;
revoke all on function public.wallet_reserve(text, uuid, bigint) from public, anon, authenticated;
revoke all on function public.wallet_refund(text) from public, anon, authenticated;
revoke all on function public.wallet_refund_stale(uuid) from public, anon, authenticated;
grant execute on function public.grant_cashback(text) to service_role;
grant execute on function public.wallet_reserve(text, uuid, bigint) to service_role;
grant execute on function public.wallet_refund(text) to service_role;
grant execute on function public.wallet_refund_stale(uuid) to service_role;
