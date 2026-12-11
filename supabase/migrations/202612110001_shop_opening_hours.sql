-- Expediente individual por barbearia. Dias: 0=domingo ... 6=sábado.
-- Não afeta os horários já registrados; valida novos agendamentos e remarcações.
begin;
alter table public.barbershops add column if not exists opening_hours jsonb not null default
'{"0":{"enabled":false,"start":"08:00","end":"21:00"},"1":{"enabled":true,"start":"08:00","end":"21:00"},"2":{"enabled":true,"start":"08:00","end":"21:00"},"3":{"enabled":true,"start":"08:00","end":"21:00"},"4":{"enabled":true,"start":"08:00","end":"21:00"},"5":{"enabled":true,"start":"08:00","end":"21:00"},"6":{"enabled":true,"start":"08:00","end":"21:00"}}'::jsonb;

create or replace function public.get_public_opening_hours(p_slug text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select bs.opening_hours from public.barbershops bs
  where bs.slug=lower(btrim(p_slug)) and bs.active=true limit 1
$$;
revoke all on function public.get_public_opening_hours(text) from public;
grant execute on function public.get_public_opening_hours(text) to anon, authenticated;

create or replace function public.validate_appointment_opening_hours()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_hours jsonb;
  v_timezone text;
  v_day jsonb;
  v_start timestamp;
  v_end timestamp;
  v_open time;
  v_close time;
begin
  if new.status='cancelled' then return new; end if;
  -- Não reprova registros antigos ao atualizar somente status, pagamento ou notas.
  if tg_op='UPDATE' and new.starts_at is not distinct from old.starts_at
    and new.ends_at is not distinct from old.ends_at
    and new.barbershop_id is not distinct from old.barbershop_id then return new; end if;

  select opening_hours, coalesce(nullif(timezone,''),'America/Sao_Paulo')
    into v_hours,v_timezone from public.barbershops where id=new.barbershop_id;
  if not found then raise exception 'Barbearia não encontrada.'; end if;
  v_start := new.starts_at at time zone v_timezone;
  v_end := new.ends_at at time zone v_timezone;
  v_day := v_hours -> extract(dow from v_start)::int::text;
  if v_day is null or coalesce((v_day->>'enabled')::boolean,false)=false then
    raise exception 'Barbearia fechada neste dia. Escolha outro dia.';
  end if;
  begin
    v_open := (v_day->>'start')::time;
    v_close := (v_day->>'end')::time;
  exception when others then
    raise exception 'Configure corretamente o horário de atendimento da barbearia.';
  end;
  if v_open >= v_close or v_start::date <> v_end::date
    or v_start::time < v_open or v_end::time > v_close then
    raise exception 'Horário fora do expediente da barbearia.';
  end if;
  return new;
end;
$$;
drop trigger if exists appointments_validate_opening_hours on public.appointments;
create trigger appointments_validate_opening_hours
before insert or update on public.appointments
for each row execute function public.validate_appointment_opening_hours();

-- Remove validações antigas fixas (08-21 e domingo) das RPCs.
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
begin
  if length(trim(coalesce(p_client_name, ''))) < 2 then
    raise exception 'Informe seu nome completo.';
  end if;
  if length(regexp_replace(coalesce(p_client_phone, ''), '[^0-9]', '', 'g')) < 10 then
    raise exception 'Informe um telefone/WhatsApp válido.';
  end if;
  if p_starts_at <= now() then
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

  v_local_start := p_starts_at at time zone v_shop.timezone;
  -- A trigger validate_appointment_opening_hours verifica o expediente individual,
  -- inclusive duração do serviço e dias fechados. Não manter a regra fixa antiga.

  insert into public.appointments (
    barbershop_id, barber_id, service_id, client_name, client_phone,
    starts_at, ends_at, status, notes
  )
  values (
    v_shop.id, p_barber_id, v_service.id, trim(p_client_name),
    trim(p_client_phone), p_starts_at,
    p_starts_at + make_interval(mins => v_service.duration_minutes),
    'confirmed', nullif(trim(coalesce(p_notes, '')), '')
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
  if v_phone !~ '^[1-9][0-9]{9,10}$' then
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
  -- O gatilho de agendamentos aplica os horários próprios de cada barbearia.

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
commit;
