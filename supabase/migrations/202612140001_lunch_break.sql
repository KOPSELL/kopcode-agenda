begin;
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
  if coalesce((v_day->>'breakEnabled')::boolean,false) and v_start::time < (v_day->>'breakEnd')::time and v_end::time > (v_day->>'breakStart')::time then
    raise exception 'Horário indisponível: intervalo de almoço da barbearia.';
  end if;
  return new;
end;
$$;
drop trigger if exists appointments_validate_opening_hours on public.appointments;
create trigger appointments_validate_opening_hours
before insert or update on public.appointments
for each row execute function public.validate_appointment_opening_hours();


-- Public, real-time availability indicator, restricted to aggregate slot counts.
-- "Online" requires the establishment to be open right now and at least one
-- bookable 30-minute slot today for an active professional/service.
create or replace function public.agenda_public_availability(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $body$
declare
  v_shop public.barbershops%rowtype;
  v_local timestamp;
  v_day jsonb;
  v_open time;
  v_close time;
  v_min_duration integer;
  v_slots integer := 0;
  v_state text;
begin
  select * into v_shop from public.barbershops where slug = lower(btrim(coalesce(p_slug,'')));
  if not found then return jsonb_build_object('state','closed','remaining',0,'label','Offline — Barbearia fechada'); end if;
  v_local := now() at time zone coalesce(v_shop.timezone,'America/Sao_Paulo');
  v_day := v_shop.opening_hours->extract(dow from v_local)::int::text;
  if not v_shop.active or coalesce((v_day->>'enabled')::boolean,false) = false
       or coalesce(v_day->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce(v_day->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  then
    return jsonb_build_object('state','closed','remaining',0,'label','Offline — Barbearia fechada');
  end if;
  v_open := (v_day->>'start')::time;
  v_close := (v_day->>'end')::time;
  if v_local::time < v_open or v_local::time >= v_close then
    return jsonb_build_object('state','closed','remaining',0,'label','Offline — Barbearia fechada');
  end if;
  if coalesce((v_day->>'breakEnabled')::boolean,false) and v_local::time >= (v_day->>'breakStart')::time and v_local::time < (v_day->>'breakEnd')::time then
    return jsonb_build_object('state','closed','remaining',0,'label','Offline — Intervalo de almoço');
  end if;
  select min(s.duration_minutes) into v_min_duration from public.services s
    where s.barbershop_id=v_shop.id and s.active;
  if v_min_duration is null then
    return jsonb_build_object('state','full','remaining',0,'label','Offline — Sem horários disponíveis');
  end if;
  select count(*)::int into v_slots
  from public.barbers b
  cross join generate_series(0,47) as slot(n)
  cross join lateral (select (v_local::date::timestamp + slot.n * interval '30 minutes') as local_start) t
  cross join lateral (select (t.local_start at time zone v_shop.timezone) as starts_at) z
  where b.barbershop_id=v_shop.id and b.active
    and t.local_start::time >= v_open
    and t.local_start + make_interval(mins=>v_min_duration) <= v_local::date::timestamp + v_close
    and (not coalesce((v_day->>'breakEnabled')::boolean,false) or t.local_start + make_interval(mins=>v_min_duration) <= v_local::date + (v_day->>'breakStart')::time or t.local_start::time >= (v_day->>'breakEnd')::time)
    and z.starts_at > now()
    and not exists(
      select 1 from public.appointments a
      where a.barbershop_id=v_shop.id and a.barber_id=b.id
        and a.status in ('pending','confirmed')
        and a.starts_at < z.starts_at + make_interval(mins=>v_min_duration)
        and a.ends_at > z.starts_at
    );
  v_state := case when v_slots=0 then 'full' when v_slots<=3 then 'limited' else 'online' end;
  return jsonb_build_object('state',v_state,'remaining',v_slots,
    'label',case v_state when 'full' then 'Offline — Sem horários disponíveis'
                          when 'limited' then 'Online — Poucos horários restantes'
                          else 'Online — Em atendimento' end);
end;
$body$;
revoke all on function public.agenda_public_availability(text) from public,anon,authenticated;
grant execute on function public.agenda_public_availability(text) to anon,authenticated;

commit;
