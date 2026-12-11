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
commit;
