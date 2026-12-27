-- Read-only, tenant-scoped statistics from the existing AI and return logs.
-- Replies use an explicit service-only receipt; admitted messages are not treated as delivered replies.
create schema if not exists agenda_ai_dashboard_private;
revoke all on schema agenda_ai_dashboard_private from public, anon, authenticated;
grant usage on schema agenda_ai_dashboard_private to authenticated;

create schema if not exists agenda_ai_private;

-- Some deployed AI tables predate the repository migration history.
-- Keep this migration usable against the current project and fail clearly
-- if the existing AI workflow schema is not installed.
create table if not exists agenda_ai_private.reply_events (
  barbershop_id uuid not null references public.barbershops(id) on delete cascade,
  message_id text not null check (length(message_id) between 5 and 180),
  client_phone text not null check (client_phone ~ '^[0-9]{10,11}$'),
  outcome text not null check (outcome in ('sent','error')),
  recorded_at timestamptz not null default now(),
  primary key (barbershop_id,message_id)
);
alter table agenda_ai_private.reply_events enable row level security;
revoke all on agenda_ai_private.reply_events from public, anon, authenticated;
create index if not exists agenda_ai_reply_events_shop_time on agenda_ai_private.reply_events(barbershop_id,recorded_at);
create index if not exists agenda_ai_processed_shop_day on agenda_ai_private.processed_messages(barbershop_id,usage_day);
create index if not exists agenda_ai_action_shop_time on agenda_ai_private.appointment_action_audit(barbershop_id,created_at);

-- Call from the n8n success/error branch AFTER Evolution returns its actual outcome.
-- The inbound message ID is the idempotency key. A successful retry replaces a prior error.
create or replace function public.whatsapp_ai_log_reply(p_barbershop_id uuid,p_instance text,p_phone text,p_message_id text,p_outcome text)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_phone text:=agenda_ai_private.normalize_whatsapp_phone(p_phone);
begin
  if v_phone is null or p_message_id is null or length(trim(p_message_id)) not between 5 and 180
     or p_outcome is null or p_outcome not in ('sent','error')
     or not exists(select 1 from public.whatsapp_connections w join public.barbershops b on b.id=w.barbershop_id
       where w.barbershop_id=p_barbershop_id and w.instance_name=p_instance and w.active and b.active)
  then return false; end if;
  insert into agenda_ai_private.reply_events(barbershop_id,message_id,client_phone,outcome)
    values(p_barbershop_id,trim(p_message_id),v_phone,p_outcome)
  on conflict (barbershop_id,message_id) do update
    set outcome='sent',recorded_at=now()
    where agenda_ai_private.reply_events.outcome='error' and excluded.outcome='sent'
      and agenda_ai_private.reply_events.client_phone=excluded.client_phone;
  return true;
end $$;
revoke all on function public.whatsapp_ai_log_reply(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.whatsapp_ai_log_reply(uuid,text,text,text,text) to service_role;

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

  -- Return suggestions are limited to a customer who opted in on their last
  -- completed appointment, without another booking and without an accepted reminder.
  with eligible as (
    select distinct on (r.phone) r.appointment, a.client_name,
      (v_day-(a.ends_at at time zone 'America/Sao_Paulo')::date) as days_away,
      a.ends_at, r.state
    from public.agenda_returns r
    join public.appointments a on a.id=r.appointment and a.barbershop_id=r.shop
    where r.shop=p_shop and r.state in ('waiting','failed','uncertain')
      and a.status='completed' and a.ends_at <= now()-interval '30 days'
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
  where c.barbershop_id=p_shop and c.last_visit_at<=now()-interval '30 days'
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

create or replace function public.whatsapp_ai_dashboard(p_shop uuid,p_days integer default 7)
returns jsonb language sql stable security invoker set search_path='' as $$
  select agenda_ai_dashboard_private.read_dashboard(p_shop,p_days);
$$;
revoke all on function public.whatsapp_ai_dashboard(uuid,integer) from public,anon,authenticated;
grant execute on function public.whatsapp_ai_dashboard(uuid,integer) to authenticated;
