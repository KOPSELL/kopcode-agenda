-- RocketMove 01, 02, 08, 14: protect authorization fields and anonymous access.
begin;
-- Known private tables are not directly exposed to anonymous callers.
-- Public booking/catalog remain accessible via their explicit SECURITY DEFINER RPCs.
do $$
declare t text;
begin
  foreach t in array array['barbershops','barbers','services','appointments',
    'product_categories','products','product_sales','shop_expenses',
    'shop_subscriptions','crm_customers','loyalty_transactions','shop_plan_usage',
    'shop_members','whatsapp_connections','whatsapp_human_support']
  loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format('revoke all on table public.%I from anon', t);
      execute format('create policy security_no_anon_direct on public.%I as restrictive for all to anon using (false) with check (false)', t);
    end if;
  end loop;
end $$;

-- Only the existing trusted backend may bind a login to a professional or
-- transfer ownership. Normal profile edits remain available.
create or replace function public.guard_barber_identity()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') then
    if tg_op = 'INSERT' then
      if new.user_id is not null then raise exception 'Vínculo de acesso exige autorização do servidor.'; end if;
    elsif new.user_id is distinct from old.user_id
       or new.barbershop_id is distinct from old.barbershop_id then
      raise exception 'Vínculo de acesso exige autorização do servidor.';
    end if;
  end if;
  return new;
end;
$$;
create trigger barbers_guard_identity before insert or update on public.barbers
for each row execute function public.guard_barber_identity();

create or replace function public.guard_shop_owner()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') then
    if tg_op = 'INSERT' then
      if auth.uid() is null or new.owner_id is distinct from auth.uid() then
        raise exception 'Proprietário inválido.';
      end if;
    elsif new.owner_id is distinct from old.owner_id then
      raise exception 'Transferência de propriedade exige autorização do servidor.';
    end if;
  end if;
  return new;
end;
$$;
create trigger barbershops_guard_owner before insert or update on public.barbershops
for each row execute function public.guard_shop_owner();

-- The front end has no membership mutation flow. Preserve server-created memberships.
do $$
begin
  if to_regclass('public.shop_members') is not null then
    execute 'revoke insert, update, delete on public.shop_members from public, anon, authenticated';
    execute 'create policy security_membership_no_insert on public.shop_members as restrictive for insert to authenticated with check (false)';
    execute 'create policy security_membership_no_update on public.shop_members as restrictive for update to authenticated using (false) with check (false)';
    execute 'create policy security_membership_no_delete on public.shop_members as restrictive for delete to authenticated using (false)';
  end if;
end $$;

-- Prevent caller-supplied accounting timestamps and links on manual product sales.
revoke insert on public.product_sales from public, anon, authenticated;
grant insert (barbershop_id, product_id, product_name, quantity, unit_price, sold_by)
on public.product_sales to authenticated;
commit;
