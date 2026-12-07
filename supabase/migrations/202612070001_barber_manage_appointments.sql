-- AgendaKopcode: criação e edição de agendamentos pelo barbeiro autenticado.
-- Execute no SQL Editor do projeto Supabase KOPCODE antes de usar os botões novos.
-- Mantém a proteção de sobreposição e o isolamento por barbearia.
begin;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.appointments'::regclass
      and conname='appointments_no_overlapping_barber_time'
  ) then
    raise exception 'Proteção contra horários duplicados ausente. Execute 202610270001_booking_collision_guard.sql antes.';
  end if;
end $$;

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

revoke all on function public.barber_save_appointment(uuid,timestamptz,text,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.barber_save_appointment(uuid,timestamptz,text,text,text,uuid,text) to authenticated;

commit;
