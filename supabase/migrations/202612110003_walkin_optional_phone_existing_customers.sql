-- Permite atendimento presencial sem número, mantendo separação de clientes.
begin;
create or replace function public.owner_create_appointment(
  p_barber_id uuid,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_client_name text,
  p_client_phone text,
  p_notes text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_shop public.barbershops%rowtype;
  v_service public.services%rowtype;
  v_booking public.appointments%rowtype;
  v_phone text;
  v_name text := btrim(coalesce(p_client_name,''));
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta para cadastrar o atendimento.' using errcode='42501';
  end if;
  select * into v_shop from public.barbershops
  where owner_id=(select auth.uid()) and active=true
    and id=(select barbershop_id from public.barbers where id=p_barber_id);
  if not found then
    raise exception 'Profissional não pertence à sua barbearia.' using errcode='42501';
  end if;
  if not exists (select 1 from public.barbers
    where id=p_barber_id and barbershop_id=v_shop.id and active=true) then
    raise exception 'Profissional não está ativo.';
  end if;
  select * into v_service from public.services
    where id=p_service_id and barbershop_id=v_shop.id and active=true;
  if not found then raise exception 'Serviço indisponível nesta barbearia.'; end if;
  if v_service.duration_minutes is null or v_service.duration_minutes<1 or v_service.duration_minutes>480 then
    raise exception 'Duração do serviço inválida.';
  end if;
  if p_starts_at is null or p_starts_at<=now() then raise exception 'Escolha uma data e horário futuros.'; end if;
  if length(v_name)<2 or length(v_name)>100 then raise exception 'Informe o nome do cliente (2 a 100 caracteres).'; end if;
  v_phone := regexp_replace(coalesce(p_client_phone,''),'[^0-9]','','g');
  if v_phone <> '' and v_phone !~ '^[1-9][0-9]{9,10} raise exception 'Informe um WhatsApp com DDD válido.'; end if;
  if length(coalesce(p_notes,''))>500 then raise exception 'Observações muito longas.'; end if;

  -- Trigger do expediente e exclusão de sobreposição são executados no INSERT.
  insert into public.appointments
    (barbershop_id,barber_id,service_id,client_name,client_phone,starts_at,ends_at,status,notes)
  values
    (v_shop.id,p_barber_id,p_service_id,v_name,v_phone,p_starts_at,
     p_starts_at+make_interval(mins=>v_service.duration_minutes),'confirmed',nullif(btrim(coalesce(p_notes,'')),''))
  returning * into v_booking;
  return jsonb_build_object('id',v_booking.id,'status',v_booking.status,'starts_at',v_booking.starts_at,'ends_at',v_booking.ends_at);
exception when exclusion_violation then
  raise exception 'Esse barbeiro já tem um atendimento nesse horário. Escolha outro.';
end;
$fn$; then raise exception 'Informe um WhatsApp com DDD válido.'; end if;
  if length(coalesce(p_notes,''))>500 then raise exception 'Observações muito longas.'; end if;

  -- Trigger do expediente e exclusão de sobreposição são executados no INSERT.
  insert into public.appointments
    (barbershop_id,barber_id,service_id,client_name,client_phone,starts_at,ends_at,status,notes)
  values
    (v_shop.id,p_barber_id,p_service_id,v_name,v_phone,p_starts_at,
     p_starts_at+make_interval(mins=>v_service.duration_minutes),'confirmed',nullif(btrim(coalesce(p_notes,'')),''))
  returning * into v_booking;
  return jsonb_build_object('id',v_booking.id,'status',v_booking.status,'starts_at',v_booking.starts_at,'ends_at',v_booking.ends_at);
exception when exclusion_violation then
  raise exception 'Esse barbeiro já tem um atendimento nesse horário. Escolha outro.';
end;
$fn$;
create or replace function public.barber_save_appointment(
  p_service_id uuid,
  p_starts_at timestamptz,
  p_client_name text,
  p_client_phone text,
  p_notes text default null,
  p_appointment_id uuid default null,
  p_status text default 'confirmed'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_user uuid := (select auth.uid());
  v_barber public.barbers%rowtype;
  v_shop public.barbershops%rowtype;
  v_service public.services%rowtype;
  v_old public.appointments%rowtype;
  v_saved public.appointments%rowtype;
  v_local_start timestamp;
  v_phone text;
  v_name text := btrim(coalesce(p_client_name,''));
  v_end timestamptz;
begin
  if v_user is null then
    raise exception 'Entre na conta do profissional para editar sua agenda.' using errcode='42501';
  end if;

  -- Escolhe o profissional pelo usuário autenticado, nunca por um ID do navegador.
  select * into v_barber from public.barbers
  where user_id=v_user and active=true
  limit 1;
  if not found then
    raise exception 'Seu perfil de profissional não está ativo.' using errcode='42501';
  end if;

  select * into v_shop from public.barbershops
  where id=v_barber.barbershop_id and active=true;
  if not found then
    raise exception 'Barbearia indisponível.' using errcode='42501';
  end if;

  v_phone := regexp_replace(coalesce(p_client_phone,''),'[^0-9]','','g');
  if length(v_phone) in (12,13) and left(v_phone,2)='55' then
    v_phone := substr(v_phone,3);
  end if;
  if length(v_name)<2 or length(v_name)>100 then
    raise exception 'Informe o nome do cliente (2 a 100 caracteres).';
  end if;
  if v_phone <> '' and v_phone !~ '^[1-9][0-9]{9,10}
    raise exception 'Informe o WhatsApp do cliente com DDD (10 ou 11 dígitos).';
  end if;
  if length(coalesce(p_notes,'')) > 500 then
    raise exception 'As observações devem ter até 500 caracteres.';
  end if;
  if p_status not in ('pending','confirmed','cancelled') then
    raise exception 'Status não permitido para edição do agendamento.';
  end if;
  if p_starts_at is null or p_starts_at<=now() then
    raise exception 'Escolha uma data e horário futuros.';
  end if;

  select * into v_service from public.services
  where id=p_service_id and barbershop_id=v_barber.barbershop_id and active=true;
  if not found then
    raise exception 'Serviço não encontrado ou indisponível para esta barbearia.';
  end if;
  if v_service.duration_minutes is null or v_service.duration_minutes<1
    or v_service.duration_minutes>480 then
    raise exception 'Duração do serviço inválida.';
  end if;

  v_end := p_starts_at+make_interval(mins=>v_service.duration_minutes);
  v_local_start := p_starts_at at time zone coalesce(nullif(v_shop.timezone,''),'America/Sao_Paulo');
  -- O trigger de agendamento verifica o expediente configurado para a barbearia.

  if p_appointment_id is null then
    if p_status='cancelled' then
      raise exception 'Não é possível criar um agendamento já cancelado.';
    end if;
    insert into public.appointments (
      barbershop_id,barber_id,service_id,client_name,client_phone,
      starts_at,ends_at,status,notes
    ) values (
      v_barber.barbershop_id,v_barber.id,v_service.id,v_name,v_phone,
      p_starts_at,v_end,p_status,nullif(btrim(coalesce(p_notes,'')),'')
    ) returning * into v_saved;
  else
    select * into v_old from public.appointments
    where id=p_appointment_id and barber_id=v_barber.id and barbershop_id=v_barber.barbershop_id
    for update;
    if not found then
      raise exception 'Agendamento não encontrado na sua agenda.' using errcode='42501';
    end if;
    if v_old.status not in ('pending','confirmed') then
      raise exception 'Agendamentos concluídos ou cancelados não podem ser alterados.';
    end if;
    update public.appointments set
      service_id=v_service.id,client_name=v_name,client_phone=v_phone,
      starts_at=p_starts_at,ends_at=v_end,status=p_status,
      notes=nullif(btrim(coalesce(p_notes,'')),'')
    where id=v_old.id
    returning * into v_saved;
  end if;

  return jsonb_build_object('id',v_saved.id,'status',v_saved.status,
    'starts_at',v_saved.starts_at,'ends_at',v_saved.ends_at);
exception
  when exclusion_violation then
    raise exception 'Este horário já está ocupado. Escolha outro horário.';
end;
$fn$; then
    raise exception 'Informe o WhatsApp do cliente com DDD (10 ou 11 dígitos).';
  end if;
  if length(coalesce(p_notes,'')) > 500 then
    raise exception 'As observações devem ter até 500 caracteres.';
  end if;
  if p_status not in ('pending','confirmed','cancelled') then
    raise exception 'Status não permitido para edição do agendamento.';
  end if;
  if p_starts_at is null or p_starts_at<=now() then
    raise exception 'Escolha uma data e horário futuros.';
  end if;

  select * into v_service from public.services
  where id=p_service_id and barbershop_id=v_barber.barbershop_id and active=true;
  if not found then
    raise exception 'Serviço não encontrado ou indisponível para esta barbearia.';
  end if;
  if v_service.duration_minutes is null or v_service.duration_minutes<1
    or v_service.duration_minutes>480 then
    raise exception 'Duração do serviço inválida.';
  end if;

  v_end := p_starts_at+make_interval(mins=>v_service.duration_minutes);
  v_local_start := p_starts_at at time zone coalesce(nullif(v_shop.timezone,''),'America/Sao_Paulo');
  if extract(isodow from v_local_start)=7
    or v_local_start::time<time '08:00'
    or (v_end at time zone coalesce(nullif(v_shop.timezone,''),'America/Sao_Paulo'))::date<>v_local_start::date
    or (v_end at time zone coalesce(nullif(v_shop.timezone,''),'America/Sao_Paulo'))::time>time '21:00'
  then
    raise exception 'Escolha um horário entre 08:00 e 21:00, de segunda a sábado.';
  end if;

  if p_appointment_id is null then
    if p_status='cancelled' then
      raise exception 'Não é possível criar um agendamento já cancelado.';
    end if;
    insert into public.appointments (
      barbershop_id,barber_id,service_id,client_name,client_phone,
      starts_at,ends_at,status,notes
    ) values (
      v_barber.barbershop_id,v_barber.id,v_service.id,v_name,v_phone,
      p_starts_at,v_end,p_status,nullif(btrim(coalesce(p_notes,'')),'')
    ) returning * into v_saved;
  else
    select * into v_old from public.appointments
    where id=p_appointment_id and barber_id=v_barber.id and barbershop_id=v_barber.barbershop_id
    for update;
    if not found then
      raise exception 'Agendamento não encontrado na sua agenda.' using errcode='42501';
    end if;
    if v_old.status not in ('pending','confirmed') then
      raise exception 'Agendamentos concluídos ou cancelados não podem ser alterados.';
    end if;
    update public.appointments set
      service_id=v_service.id,client_name=v_name,client_phone=v_phone,
      starts_at=p_starts_at,ends_at=v_end,status=p_status,
      notes=nullif(btrim(coalesce(p_notes,'')),'')
    where id=v_old.id
    returning * into v_saved;
  end if;

  return jsonb_build_object('id',v_saved.id,'status',v_saved.status,
    'starts_at',v_saved.starts_at,'ends_at',v_saved.ends_at);
exception
  when exclusion_violation then
    raise exception 'Este horário já está ocupado. Escolha outro horário.';
end;
$fn$;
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

  -- Agendamentos presenciais sem telefone são válidos, mas não devem
  -- ser unidos a um único cadastro CRM pelo número vazio.
  if nullif(regexp_replace(coalesce(new.client_phone, ''), '\\D', '', 'g'), '') is null then
    return new;
  end if;

  select name into v_service_name from public.services
  where id = new.service_id and barbershop_id = new.barbershop_id;

  insert into public.crm_customers (barbershop_id, full_name, phone, preferred_services)
  values (new.barbershop_id, new.client_name, regexp_replace(new.client_phone, '\D', '', 'g'),
          case when v_service_name is null then '{}' else array[v_service_name] end)
  on conflict (barbershop_id, phone) do update
    set full_name = excluded.full_name,
        preferred_services = case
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
create or replace function public.get_staff_appointment_customers()
returns table(id uuid, full_name text, phone text)
language sql stable security definer set search_path = ''
as $staff$
  select c.id, c.full_name, c.phone
  from public.crm_customers c
  where auth.uid() is not null and (
    exists (select 1 from public.barbershops s where s.id = c.barbershop_id and s.owner_id = (select auth.uid()))
    or exists (select 1 from public.barbers b where b.barbershop_id = c.barbershop_id and b.user_id = (select auth.uid()) and b.active=true)
  )
  order by c.full_name
  limit 1000;
$staff$;
revoke all on function public.get_staff_appointment_customers() from public,anon,authenticated;
grant execute on function public.get_staff_appointment_customers() to authenticated;

create or replace function agenda_reminders_private.enqueue_booking_confirmation()
returns trigger language plpgsql security definer set search_path = ''
as $notify$
begin
  if new.status in ('pending','confirmed') and new.starts_at > now()
    and nullif(regexp_replace(coalesce(new.client_phone,''),'[^0-9]','','g'),'') is not null then
    insert into agenda_reminders_private.booking_dispatch(appointment_id,shop_id)
    values(new.id,new.barbershop_id)
    on conflict (appointment_id) do nothing;
  end if;
  return new;
end;
$notify$;

commit;
