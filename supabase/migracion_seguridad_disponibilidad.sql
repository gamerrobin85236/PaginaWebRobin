-- Arregla el aviso "Security Definer View" de Supabase (public.account_availability).
-- La tienda ahora lee los conteos con una función; la vista queda solo para el servidor de pagos.
create or replace function public.get_account_availability()
returns table (product_id uuid, account_type text, available integer)
language sql stable security definer set search_path = public as $$
  select product_id, account_type, count(*)::int
  from public.game_accounts
  where status = 'available'
  group by product_id, account_type;
$$;
revoke all on function public.get_account_availability() from public;
grant execute on function public.get_account_availability() to anon, authenticated, service_role;

alter view public.account_availability set (security_invoker = true);
revoke select on public.account_availability from anon, authenticated;
