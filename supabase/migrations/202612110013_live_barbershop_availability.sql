begin;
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