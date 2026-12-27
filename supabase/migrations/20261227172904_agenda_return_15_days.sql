-- Existing individual 30-day reminders keep their original promise.
-- New bookings schedule a 15-day reminder only with recorded affirmative permission.
alter table public.agenda_returns
 add column delay_days integer not null default 30 check (delay_days in (15,30)),
 add column stop_code uuid not null default gen_random_uuid() unique;

create schema if not exists agenda_return_private;
revoke all on schema agenda_return_private from public,anon,authenticated;
grant usage on schema agenda_return_private to anon,authenticated,service_role;
create table agenda_return_private.suppressed (
 shop uuid not null references public.barbershops(id) on delete cascade,
 phone text not null,
 primary key(shop,phone)
);
alter table agenda_return_private.suppressed enable row level security;
revoke all on agenda_return_private.suppressed from public,anon,authenticated;
grant select on agenda_return_private.suppressed to service_role;
create policy return_service_read on agenda_return_private.suppressed for select to service_role using (true);

create table agenda_return_private.permissions (
 shop uuid not null references public.barbershops(id) on delete cascade,
 phone text not null,
 granted_at timestamptz not null default now(),
 source_appointment uuid references public.appointments(id) on delete set null,
 primary key(shop,phone)
);
alter table agenda_return_private.permissions enable row level security;
revoke all on agenda_return_private.permissions from public,anon,authenticated;
grant select on agenda_return_private.permissions to service_role;
create policy return_permission_service_read on agenda_return_private.permissions for select to service_role using (true);

create function agenda_return_private.suppress(p_shop uuid,p_phone text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_shop::text||':'||p_phone,0));
 insert into agenda_return_private.suppressed values(p_shop,p_phone) on conflict do nothing;
 delete from agenda_return_private.permissions where shop=p_shop and phone=p_phone;
 update public.agenda_returns set state='stopped' where shop=p_shop and phone=p_phone and state in ('waiting','sending');
end $$;
revoke all on function agenda_return_private.suppress(uuid,text) from public,anon,authenticated;

create function agenda_return_private.register(p_appointment uuid,p_token text,p_preference text) returns boolean
language plpgsql security definer set search_path='' as $$
declare v_shop uuid; v_phone text;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' or (p_preference is not null and p_preference not in ('allow','stop')) then return false; end if;
 select a.barbershop_id,regexp_replace(regexp_replace(a.client_phone,'[^0-9]','','g'),'^55([0-9]{10,11})$','\1')
 into v_shop,v_phone from public.appointments a
 join kopcode_customer_private.booking_access b on a.id=b.appointment_id and a.barbershop_id=b.shop_id
 where a.id=p_appointment and a.created_at>now()-interval '10 minutes' and b.token_hash=sha256(convert_to(p_token,'UTF8'));
 if v_shop is null or v_phone is null or v_phone !~ '^[1-9][0-9]9?[0-9]{8}$' then return false; end if;
 if p_preference='stop' then perform agenda_return_private.suppress(v_shop,v_phone); return true; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_shop::text||':'||v_phone,0));
 if exists(select 1 from agenda_return_private.suppressed where shop=v_shop and phone=v_phone) then return true; end if;
 if p_preference='allow' then
   insert into agenda_return_private.permissions(shop,phone,source_appointment) values(v_shop,v_phone,p_appointment) on conflict do nothing;
 end if;
 if not exists(select 1 from agenda_return_private.permissions where shop=v_shop and phone=v_phone) then return true; end if;
 insert into public.agenda_returns(appointment,shop,phone,delay_days)
 values(p_appointment,v_shop,v_phone,15) on conflict do nothing;
 return true;
end $$;
revoke all on function agenda_return_private.register(uuid,text,text) from public,anon,authenticated;
grant execute on function agenda_return_private.register(uuid,text,text) to anon,authenticated;
create function public.agenda_return_register(p_appointment uuid,p_token text,p_preference text) returns boolean
language sql security invoker set search_path='' as $$ select agenda_return_private.register(p_appointment,p_token,p_preference) $$;
revoke all on function public.agenda_return_register(uuid,text,text) from public,anon,authenticated;
grant execute on function public.agenda_return_register(uuid,text,text) to anon,authenticated;

-- Existing device profiles can explicitly change permission at any time, without a checkout.
create function agenda_return_private.preference(p_slug text,p_token text,p_preference text) returns text
language plpgsql security definer set search_path='' as $$
declare v_shop uuid; v_phone text; v_appointment uuid;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' or p_preference is null or p_preference not in ('allow','stop') then return 'invalid'; end if;
 select a.barbershop_id,regexp_replace(regexp_replace(a.client_phone,'[^0-9]','','g'),'^55([0-9]{10,11})$','\1'),a.id
 into v_shop,v_phone,v_appointment from public.appointments a
 join kopcode_customer_private.booking_access b on a.id=b.appointment_id and a.barbershop_id=b.shop_id
 join public.barbershops sh on sh.id=a.barbershop_id and sh.slug=lower(trim(p_slug)) and sh.active
 where b.token_hash=sha256(convert_to(p_token,'UTF8'))
 order by a.created_at desc,a.id desc limit 1;
 if v_shop is null then return 'no_booking'; end if;
 if v_phone is null or v_phone !~ '^[1-9][0-9]9?[0-9]{8}$' then return 'invalid'; end if;
 if p_preference='stop' then perform agenda_return_private.suppress(v_shop,v_phone); return 'saved'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_shop::text||':'||v_phone,0));
 -- A new affirmative choice through a previously established device may restore permission.
 delete from agenda_return_private.suppressed where shop=v_shop and phone=v_phone;
 insert into agenda_return_private.permissions(shop,phone,source_appointment) values(v_shop,v_phone,v_appointment)
 on conflict (shop,phone) do update set granted_at=excluded.granted_at,source_appointment=excluded.source_appointment;
 -- Only future appointments or recent visits qualify; the view also rejects later bookings.
 insert into public.agenda_returns(appointment,shop,phone,delay_days)
 select a.id,v_shop,v_phone,15 from public.appointments a where a.id=v_appointment
 and a.status in ('pending','confirmed','completed') and a.ends_at>now()-interval '17 days'
 on conflict do nothing;
 return 'saved';
end $$;
revoke all on function agenda_return_private.preference(text,text,text) from public,anon,authenticated;
grant execute on function agenda_return_private.preference(text,text,text) to anon,authenticated;
create function public.agenda_return_preference(p_slug text,p_token text,p_preference text) returns text
language sql security invoker set search_path='' as $$ select agenda_return_private.preference(p_slug,p_token,p_preference) $$;
revoke all on function public.agenda_return_preference(text,text,text) from public,anon,authenticated;
grant execute on function public.agenda_return_preference(text,text,text) to anon,authenticated;

create function agenda_return_private.stop(p_code uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare v_shop uuid; v_phone text;
begin
 select shop,phone into v_shop,v_phone from public.agenda_returns where stop_code=p_code;
 if not found then return false; end if;
 perform agenda_return_private.suppress(v_shop,v_phone);
 return true;
end $$;
revoke all on function agenda_return_private.stop(uuid) from public,anon,authenticated;
grant execute on function agenda_return_private.stop(uuid) to anon,authenticated;
create function public.agenda_return_stop(p_code uuid) returns boolean
language sql security invoker set search_path='' as $$ select agenda_return_private.stop(p_code) $$;
revoke all on function public.agenda_return_stop(uuid) from public,anon,authenticated;
grant execute on function public.agenda_return_stop(uuid) to anon,authenticated;

create or replace view public.agenda_due_returns with (security_invoker=true) as
 select r.appointment,r.shop,r.phone,b.name,b.slug,w.instance_name,r.delay_days,r.stop_code
 from public.agenda_returns r join public.appointments a on a.id=r.appointment and a.barbershop_id=r.shop
 join public.barbershops b on b.id=r.shop and b.active
 join public.whatsapp_connections w on w.barbershop_id=b.id and w.active and w.instance_name='ak-'||left(replace(b.id::text,'-',''),20)
 where r.state='waiting' and r.phone ~ '^[1-9][0-9]9?[0-9]{8}$'
 and a.status='completed' and a.ends_at<=now()-make_interval(days=>r.delay_days)
 and a.ends_at>now()-make_interval(days=>r.delay_days+2)
 and r.phone=regexp_replace(regexp_replace(a.client_phone,'[^0-9]','','g'),'^55([0-9]{10,11})$','\1')
 and (r.delay_days=30 or exists(select 1 from agenda_return_private.permissions p where p.shop=r.shop and p.phone=r.phone))
 and not exists(select 1 from agenda_return_private.suppressed z where z.shop=r.shop and z.phone=r.phone)
 and not exists(select 1 from public.appointments x where x.barbershop_id=r.shop and x.id<>a.id
 and x.status in ('confirmed','pending','completed') and (x.starts_at>a.starts_at or (x.starts_at=a.starts_at and x.id>a.id))
 and regexp_replace(regexp_replace(x.client_phone,'[^0-9]','','g'),'^55([0-9]{10,11})$','\1')=r.phone);
revoke all on public.agenda_due_returns from public,anon,authenticated;
grant select on public.agenda_due_returns to service_role;

create or replace function agenda_ai_dashboard_private.read_dashboard(p_shop uuid,p_days integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_day date := (now() at time zone 'America/Sao_Paulo')::date;
  v_start date;
  v_from timestamptz;
  v_result jsonb;
  v_connection jsonb;
  v_suggestions jsonb;
  v_suggestion_count bigint;
  v_inactive bigint;
begin
  if auth.uid() is null or not exists(select 1 from public.barbershops b where b.id=p_shop and b.owner_id=auth.uid())
     or p_days is null or p_days not in (0,1,7,30) then
    return null;
  end if;
  v_start:=case when p_days=0 then date '2000-01-01' else v_day-(p_days-1) end;
  v_from:=v_start::timestamp at time zone 'America/Sao_Paulo';
  select jsonb_build_object('registered',true,'enabled',w.active,'instance',w.instance_name,'registered_at',w.created_at)
    into v_connection from public.whatsapp_connections w where w.barbershop_id=p_shop order by w.updated_at desc limit 1;

  -- Return suggestions use the actual scheduled delay and exclude opt-outs.
  with eligible as (
    select distinct on (r.phone) r.appointment, a.client_name,
      (v_day-(a.ends_at at time zone 'America/Sao_Paulo')::date) as days_away,
      a.ends_at, r.state
    from public.agenda_returns r
    join public.appointments a on a.id=r.appointment and a.barbershop_id=r.shop
    where r.shop=p_shop and r.state in ('waiting','failed','uncertain')
      and a.status='completed' and a.ends_at <= now()-make_interval(days=>r.delay_days)
      and (r.delay_days=30 or exists(select 1 from agenda_return_private.permissions p where p.shop=r.shop and p.phone=r.phone))
 and not exists(select 1 from agenda_return_private.suppressed z where z.shop=r.shop and z.phone=r.phone)
      and r.phone=agenda_ai_private.normalize_whatsapp_phone(a.client_phone)
      and not exists(select 1 from public.appointments x
        where x.barbershop_id=p_shop and x.id<>a.id and x.status in ('confirmed','pending','completed')
          and (x.starts_at>a.starts_at or (x.starts_at=a.starts_at and x.id>a.id))
          and agenda_ai_private.normalize_whatsapp_phone(x.client_phone)=r.phone)
    order by r.phone,a.ends_at desc
  ), chosen as (select * from eligible order by days_away desc,appointment limit 12)
  select (select count(*) from eligible),
    coalesce(jsonb_agg(jsonb_build_object('id',appointment,'name',client_name,'days',days_away,'state',state) order by days_away desc,appointment),'[]'::jsonb)
  into v_suggestion_count,v_suggestions from chosen;

  -- General CRM opportunity count: not a permission to send promotions.
  select count(*) into v_inactive
  from public.crm_customers c
  where c.barbershop_id=p_shop and c.last_visit_at<=now()-interval '15 days'
    and c.total_visits>0
    and not exists(select 1 from public.appointments a
      where a.barbershop_id=p_shop and a.status in ('pending','confirmed') and a.starts_at>now()
        and agenda_ai_private.normalize_whatsapp_phone(a.client_phone)=agenda_ai_private.normalize_whatsapp_phone(c.phone));

  select jsonb_build_object(
    'connection',coalesce(v_connection,jsonb_build_object('registered',false,'enabled',false)),
    'start',case when p_days=0 then null else v_start end,'end',v_day,
    'messages',(select count(*) from agenda_ai_private.processed_messages m where m.barbershop_id=p_shop and m.usage_day between v_start and v_day),
    'clients_processed',(select count(distinct m.client_phone) from agenda_ai_private.processed_messages m where m.barbershop_id=p_shop and m.usage_day between v_start and v_day),
    'last_processed',(select max(m.created_at) from agenda_ai_private.processed_messages m where m.barbershop_id=p_shop),
    'reply_logs',(select count(*) from agenda_ai_private.reply_events e where e.barbershop_id=p_shop and e.recorded_at>=v_from),
    'replies_sent',(select count(*) from agenda_ai_private.reply_events e where e.barbershop_id=p_shop and e.recorded_at>=v_from and outcome='sent'),
    'clients_answered',(select count(distinct e.client_phone) from agenda_ai_private.reply_events e where e.barbershop_id=p_shop and e.recorded_at>=v_from and outcome='sent'),
    'reply_errors',(select count(*) from agenda_ai_private.reply_events e where e.barbershop_id=p_shop and e.recorded_at>=v_from and outcome='error'),
    'last_reply',(select max(e.recorded_at) from agenda_ai_private.reply_events e where e.barbershop_id=p_shop and outcome='sent'),
    'support_requests',(select count(*) from public.whatsapp_human_support h where h.barbershop_id=p_shop and h.requested_at>=v_from),
    'limit_clients',(select count(distinct u.client_phone) from agenda_ai_private.daily_usage u where u.barbershop_id=p_shop and u.usage_day between v_start and v_day and u.used_count>=6),
    'rescheduled',(select count(*) from agenda_ai_private.appointment_action_audit a where a.barbershop_id=p_shop and a.created_at>=v_from and a.action='reschedule'),
    'cancelled',(select count(*) from agenda_ai_private.appointment_action_audit a where a.barbershop_id=p_shop and a.created_at>=v_from and a.action='cancel'),
    'returns_accepted',(select count(*) from public.agenda_returns r where r.shop=p_shop and r.state='accepted' and r.processed_at>=v_from),
    'return_suggestions',v_suggestions,'return_suggestion_count',v_suggestion_count,'inactive_customers',v_inactive
  ) into v_result;
  return v_result;
end $$;
revoke all on function agenda_ai_dashboard_private.read_dashboard(uuid,integer) from public,anon,authenticated;
grant execute on function agenda_ai_dashboard_private.read_dashboard(uuid,integer) to authenticated;

