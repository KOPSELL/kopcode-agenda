-- RocketMove 04, 06, 14: protect commercial and financial writes.
-- Apply and test on isolated staging first. No historical records are changed.
begin;

-- Owners can see their own subscription, never administer its commercial fields.
alter table public.shop_subscriptions enable row level security;
drop policy if exists "Owners manage own subscription" on public.shop_subscriptions;
drop policy if exists "Owners read own subscription" on public.shop_subscriptions;
create policy "Owners read own subscription" on public.shop_subscriptions
for select to authenticated using (exists (
  select 1 from public.barbershops b where b.id = shop_subscriptions.barbershop_id
  and b.owner_id = (select auth.uid())
));
-- Restrictive policies also protect against legacy permissive policies.
create policy security_subscription_read on public.shop_subscriptions as restrictive
for select to authenticated using (exists (
  select 1 from public.barbershops b where b.id = shop_subscriptions.barbershop_id
  and b.owner_id = (select auth.uid())
));
create policy security_subscription_no_insert on public.shop_subscriptions as restrictive
for insert to anon, authenticated with check (false);
create policy security_subscription_no_update on public.shop_subscriptions as restrictive
for update to anon, authenticated using (false) with check (false);
create policy security_subscription_no_delete on public.shop_subscriptions as restrictive
for delete to anon, authenticated using (false);
revoke all on public.shop_subscriptions from public, anon, authenticated;
grant select on public.shop_subscriptions to authenticated;

-- All new appointments obtain the price from the service in their own shop.
create or replace function public.set_appointment_price_snapshot()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  select s.price into new.price_at_booking
  from public.services s where s.id = new.service_id
    and s.barbershop_id = new.barbershop_id;
  if not found or new.price_at_booking is null or new.price_at_booking < 0 then
    raise exception 'Serviço ou preço inválido.';
  end if;
  return new;
end;
$$;

-- The browser only changes operational status; checkout uses the existing RPC.
-- Keep the old SELECT/RLS scope, and block direct create/delete.
revoke insert, update, delete on public.appointments from public, anon, authenticated;
grant update (status) on public.appointments to authenticated;
create policy security_appointment_no_insert on public.appointments as restrictive
for insert to anon, authenticated with check (false);
create policy security_appointment_no_delete on public.appointments as restrictive
for delete to anon, authenticated using (false);

create or replace function public.guard_appointment_finance()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.price_at_booking is distinct from old.price_at_booking
     or new.service_id is distinct from old.service_id
     or new.barbershop_id is distinct from old.barbershop_id then
    raise exception 'Preço e vínculo históricos são imutáveis.';
  end if;
  if old.status = 'completed' and (
    new.status is distinct from old.status
    or new.payment_method is distinct from old.payment_method
    or new.discount_amount is distinct from old.discount_amount
    or new.discount_reason is distinct from old.discount_reason
    or new.loyalty_points_awarded is distinct from old.loyalty_points_awarded
  ) then
    raise exception 'Atendimento encerrado não pode ser reaberto ou alterado.';
  end if;
  if current_user in ('anon','authenticated') and (
    (new.status = 'completed' and old.status is distinct from 'completed')
    or new.payment_method is distinct from old.payment_method
    or new.discount_amount is distinct from old.discount_amount
    or new.discount_reason is distinct from old.discount_reason
    or new.loyalty_points_awarded is distinct from old.loyalty_points_awarded
  ) then
    raise exception 'Use o fechamento autorizado do atendimento.';
  end if;
  return new;
end;
$$;
create trigger appointments_guard_finance
before update on public.appointments for each row
execute function public.guard_appointment_finance();

-- Preserve the existing manual sale flow and the transactional checkout.
-- No direct edit/delete of past sales. The existing INSERT trigger recalculates price/stock.
revoke update, delete on public.product_sales from public, anon, authenticated;
create policy security_sales_no_update on public.product_sales as restrictive
for update to anon, authenticated using (false) with check (false);
create policy security_sales_no_delete on public.product_sales as restrictive
for delete to anon, authenticated using (false);
create policy security_sales_manual_insert on public.product_sales as restrictive
for insert to authenticated with check (
  sold_by = (select auth.uid()) and appointment_id is null and payment_method is null
);

-- Checkout validates the owner, locks the appointment, requires confirmed status,
-- and records a MANUAL payment declaration (not a provider-confirmed transaction).
create or replace function public.complete_appointment_with_payment(
  p_appointment_id uuid,
  p_payment_method text,
  p_discount_amount numeric default 0,
  p_discount_reason text default null,
  p_products jsonb default '[]'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment public.appointments%rowtype;
  v_service_price numeric(10,2);
  v_discount numeric(10,2);
  v_item jsonb;
  v_product_id uuid;
  v_quantity integer;
begin
  if auth.uid() is null then
    raise exception 'Faça login para concluir o atendimento.';
  end if;

  if p_payment_method is null or p_payment_method not in ('dinheiro','credito','debito','pix','outro') then
    raise exception 'Forma de pagamento inválida.';
  end if;

  select a.* into v_appointment
  from public.appointments a
  join public.barbershops bs on bs.id = a.barbershop_id
  where a.id = p_appointment_id
    and bs.owner_id = auth.uid()
  for update of a;

  if not found then
    raise exception 'Agendamento não encontrado ou sem permissão.';
  end if;

  if v_appointment.status = 'completed' then
    raise exception 'Este atendimento já foi concluído.';
  end if;

  if v_appointment.status is distinct from 'confirmed' then
    raise exception 'Confirme o agendamento antes de concluir o atendimento.';
  end if;

  select coalesce(v_appointment.price_at_booking, s.price, 0)
    into v_service_price
  from public.services s
  where s.id = v_appointment.service_id
    and s.barbershop_id = v_appointment.barbershop_id;

  v_service_price := coalesce(v_service_price, v_appointment.price_at_booking, 0);
  v_discount := coalesce(p_discount_amount, 0);

  if v_discount < 0 or v_discount > v_service_price then
    raise exception 'Desconto inválido para o valor do serviço.';
  end if;

  if v_discount > 0 and nullif(btrim(p_discount_reason), '') is null then
    raise exception 'Informe o motivo do desconto.';
  end if;

  update public.appointments
  set status = 'completed',
      payment_method = p_payment_method,
      discount_amount = v_discount,
      discount_reason = nullif(btrim(p_discount_reason), '')
  where id = p_appointment_id;

  for v_item in
    select value from jsonb_array_elements(coalesce(p_products, '[]'::jsonb))
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;

    if v_quantity is null or v_quantity < 1 then
      raise exception 'Quantidade de produto inválida.';
    end if;

    insert into public.product_sales (
      barbershop_id, product_id, product_name, quantity, unit_price,
      sold_by, appointment_id, payment_method
    )
    values (
      v_appointment.barbershop_id, v_product_id, 'Venda vinculada ao atendimento',
      v_quantity, 0, auth.uid(), p_appointment_id, p_payment_method
    );
  end loop;
end;
$$;

revoke all on function public.complete_appointment_with_payment(uuid,text,numeric,text,jsonb) from public;
grant execute on function public.complete_appointment_with_payment(uuid,text,numeric,text,jsonb) to authenticated;

commit;
