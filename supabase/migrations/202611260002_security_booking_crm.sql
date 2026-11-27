-- RocketMove 05, 07, 14: bound public booking and preserve CRM identity.
-- Requires commercial/finance migration first. No historical rows rewritten.
begin;
create table if not exists public.security_booking_limits (
  barbershop_id uuid primary key references public.barbershops(id) on delete cascade,
  window_start timestamptz not null,
  accepted_count integer not null check (accepted_count > 0)
);
alter table public.security_booking_limits enable row level security;
revoke all on public.security_booking_limits from public, anon, authenticated;

create or replace function public.create_public_appointment(
  p_slug text,
  p_barber_id uuid,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_client_name text,
  p_client_phone text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shop public.barbershops%rowtype;
  v_service public.services%rowtype;
  v_appointment public.appointments%rowtype;
  v_local_start timestamp;
  v_phone text;
  v_window timestamptz;
  v_count integer;
begin
  if length(trim(coalesce(p_client_name, ''))) not between 2 and 120 then
    raise exception 'Informe seu nome completo.';
  end if;
  v_phone := regexp_replace(coalesce(p_client_phone, ''), '[^0-9]', '', 'g');
  if length(v_phone) not between 10 and 15 or length(coalesce(p_client_phone,'')) > 40 then
    raise exception 'Informe um telefone/WhatsApp válido.';
  end if;
  if length(coalesce(p_notes,'')) > 1000 then
    raise exception 'Observação muito longa.';
  end if;
  if p_starts_at is null or p_starts_at <= now() or p_starts_at > now() + interval '90 days' then
    raise exception 'Escolha um horário futuro.';
  end if;

  select * into v_shop
  from public.barbershops
  where slug = lower(trim(p_slug)) and active = true;

  if not found then
    raise exception 'Barbearia não encontrada ou indisponível.';
  end if;

  select * into v_service
  from public.services
  where id = p_service_id and barbershop_id = v_shop.id and active = true;

  if not found then
    raise exception 'Serviço indisponível.';
  end if;

  if not exists (
    select 1 from public.barbers
    where id = p_barber_id and barbershop_id = v_shop.id and active = true
  ) then
    raise exception 'Profissional indisponível.';
  end if;

  -- Serialize per shop to keep limits atomic under concurrent requests.
  perform pg_advisory_xact_lock(hashtextextended('public-booking:' || v_shop.id::text, 0));
  select count(*) into v_count from public.appointments a
  where a.barbershop_id = v_shop.id and a.starts_at > now()
    and a.status in ('pending','confirmed')
    and regexp_replace(a.client_phone, '[^0-9]', '', 'g') = v_phone;
  if v_count >= 5 then
    raise exception 'Limite de reservas em aberto. Entre em contato com a barbearia.';
  end if;
  v_window := date_bin(interval '10 minutes', now(), timestamptz '2000-01-01 00:00:00+00');
  insert into public.security_booking_limits (barbershop_id, window_start, accepted_count)
  values (v_shop.id, v_window, 1)
  on conflict (barbershop_id) do update set
    window_start = excluded.window_start,
    accepted_count = case when public.security_booking_limits.window_start = excluded.window_start
      then public.security_booking_limits.accepted_count + 1 else 1 end
  returning accepted_count into v_count;
  if v_count > 40 then
    raise exception 'Muitas reservas recentes. Entre em contato com a barbearia.';
  end if;

  v_local_start := p_starts_at at time zone v_shop.timezone;
  if extract(isodow from v_local_start) > 6
     or v_local_start::time < time '08:00'
     or v_service.duration_minutes <= 0
     or v_local_start + make_interval(mins => v_service.duration_minutes) > v_local_start::date + time '21:00' then
    raise exception 'Horário fora da janela de atendimento.';
  end if;

  insert into public.appointments (
    barbershop_id, barber_id, service_id, client_name, client_phone,
    starts_at, ends_at, status, notes
  )
  values (
    v_shop.id, p_barber_id, v_service.id, trim(p_client_name),
    v_phone, p_starts_at,
    p_starts_at + make_interval(mins => v_service.duration_minutes),
    'pending', nullif(trim(coalesce(p_notes, '')), '')
  )
  returning * into v_appointment;

  return jsonb_build_object(
    'id', v_appointment.id,
    'starts_at', v_appointment.starts_at,
    'ends_at', v_appointment.ends_at,
    'status', v_appointment.status,
    'shop_name', v_shop.name
  );
exception
  when exclusion_violation then
    raise exception 'Esse horário acabou de ser reservado. Escolha outro horário.';
end;
$$;

revoke all on function public.create_public_appointment(text,uuid,uuid,timestamptz,text,text,text) from public;
grant execute on function public.create_public_appointment(text,uuid,uuid,timestamptz,text,text,text) to anon, authenticated;

create or replace function public.sync_crm_from_appointment()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_customer_id uuid;
  v_service_name text;
  v_was_no_show boolean := false;
begin
  if tg_op = 'UPDATE' then
    v_was_no_show := old.status = 'no_show';
  end if;

  select name into v_service_name from public.services
  where id = new.service_id and barbershop_id = new.barbershop_id;

  insert into public.crm_customers (barbershop_id, full_name, phone, preferred_services)
  values (new.barbershop_id, new.client_name, regexp_replace(new.client_phone, '\D', '', 'g'),
          case when v_service_name is null then '{}' else array[v_service_name] end)
  on conflict (barbershop_id, phone) do update
    set preferred_services = case
          when v_service_name is null or v_service_name = any(public.crm_customers.preferred_services)
          then public.crm_customers.preferred_services
          else array_append(public.crm_customers.preferred_services, v_service_name)
        end,
        updated_at = now()
  returning id into v_customer_id;

  if new.status = 'completed' and not coalesce(new.loyalty_points_awarded, false) then
    update public.crm_customers set
      total_visits = total_visits + 1,
      loyalty_points = loyalty_points + 1,
      last_visit_at = new.starts_at,
      updated_at = now()
    where id = v_customer_id;
    insert into public.loyalty_transactions (barbershop_id, customer_id, appointment_id, points, description)
    values (new.barbershop_id, v_customer_id, new.id, 1, 'Ponto por atendimento concluído');
    new.loyalty_points_awarded := true;
  elsif new.status = 'no_show' and not v_was_no_show then
    update public.crm_customers set no_show_count = no_show_count + 1, updated_at = now()
    where id = v_customer_id;
  end if;
  return new;
end;
$$;

-- Browser only reads CRM today. Points and visits are maintained by the trigger.
revoke insert, update, delete on public.crm_customers from public, anon, authenticated;
revoke insert, update, delete on public.loyalty_transactions from public, anon, authenticated;
create policy security_crm_no_insert on public.crm_customers as restrictive for insert to anon, authenticated with check (false);
create policy security_crm_no_update on public.crm_customers as restrictive for update to anon, authenticated using (false) with check (false);
create policy security_crm_no_delete on public.crm_customers as restrictive for delete to anon, authenticated using (false);
-- An existing duplicate must be reviewed in staging, not silently removed.
create unique index if not exists loyalty_one_credit_per_appointment
on public.loyalty_transactions(barbershop_id, appointment_id) where appointment_id is not null and points > 0;

create or replace function public.get_public_products(p_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'description', p.description,
    'price', p.price, 'photo_url', p.photo_url,
    'category', c.name
  ) order by c.name nulls last, p.name), '[]'::jsonb)
  from public.products p
  join public.barbershops b on b.id = p.barbershop_id
  left join public.product_categories c on c.id = p.category_id and c.barbershop_id = p.barbershop_id
  where b.slug = lower(trim(p_slug)) and b.active = true and p.active = true and p.stock_quantity > 0;
$$;

revoke all on function public.get_public_products(text) from public;
grant execute on function public.get_public_products(text) to anon, authenticated;

create or replace function public.enforce_barber_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text := 'inicio';
  v_status text := 'trialing';
  v_limit integer := 2;
  v_count integer := 0;
  v_trial_ends_at timestamptz;
  v_period_end timestamptz;
begin
  if not new.active then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.active is true and old.barbershop_id = new.barbershop_id then
    return new;
  end if;

  perform 1 from public.barbershops where id = new.barbershop_id for update;
  select coalesce(ss.plan_code, 'inicio'), coalesce(ss.status, 'trialing'), ss.trial_ends_at, ss.current_period_end
    into v_plan, v_status, v_trial_ends_at, v_period_end
  from public.shop_subscriptions ss
  where ss.barbershop_id = new.barbershop_id
  limit 1;

  v_plan := coalesce(v_plan, 'inicio');
  v_status := coalesce(v_status, 'trialing');
  if not ((v_status = 'active' and (v_period_end is null or v_period_end > now())) or (v_status = 'trialing' and v_trial_ends_at > now())) then
    v_plan := 'inicio';
  end if;

  v_limit := case v_plan
    when 'premium' then 4
    when 'definitivo' then 2147483647
    else 2
  end;

  if tg_op = 'INSERT' then
    select count(*) into v_count
    from public.barbers b
    where b.barbershop_id = new.barbershop_id and b.active is true;
  else
    select count(*) into v_count
    from public.barbers b
    where b.barbershop_id = new.barbershop_id
      and b.active is true
      and b.id <> new.id;
  end if;

  if v_count >= v_limit then
    raise exception 'Seu plano % permite até % profissionais ativos. Faça upgrade para adicionar outro profissional.', v_plan, case when v_plan = 'definitivo' then 'ilimitado' else v_limit::text end;
  end if;

  return new;
end;
$$;

commit;
