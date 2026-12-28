-- New consent applies to a single reminder at 15 days. Legacy 30-day
-- consent must not be silently accelerated.
alter table public.agenda_returns add column if not exists consent_days int not null default 30 check (consent_days in (15,30));
alter table public.agenda_returns add column if not exists optout_token uuid not null default gen_random_uuid();
create unique index if not exists agenda_returns_optout_token on public.agenda_returns(optout_token);
create table if not exists agenda_ai_dashboard_private.return_optouts (
 shop uuid not null references public.barbershops(id) on delete cascade,
 phone text not null, revoked_at timestamptz not null default now(), primary key(shop,phone)
);
alter table agenda_ai_dashboard_private.return_optouts enable row level security;
revoke all on agenda_ai_dashboard_private.return_optouts from public,anon,authenticated;
-- The existing subscription catalog has no AI feature flag. Honor its current
-- entitlements (all valid subscriptions/trials), not a guessed plan code.
create or replace function agenda_ai_dashboard_private.plan_valid(p_shop uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.shop_subscriptions s where s.barbershop_id=p_shop and
 ((s.status='trialing' and s.trial_ends_at>now()) or
 (s.status='active' and coalesce(s.current_period_end,s.current_period_ends_at,'infinity'::timestamptz)>now())));
$$;
revoke all on function agenda_ai_dashboard_private.plan_valid(uuid) from public,anon,authenticated;
grant usage on schema agenda_ai_dashboard_private to service_role;
grant execute on function agenda_ai_dashboard_private.plan_valid(uuid) to service_role;
grant select on agenda_ai_dashboard_private.return_optouts to service_role;

create or replace function agenda_ai_dashboard_private.agenda_return_request_v2(a uuid,t text)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if t is null or length(t)<20 then return null; end if;
 insert into public.agenda_returns(appointment,shop,phone,consent_days)
 select x.id,x.barbershop_id,agenda_ai_private.normalize_whatsapp_phone(x.client_phone),15
 from public.appointments x join kopcode_customer_private.booking_access b on b.appointment_id=x.id and b.shop_id=x.barbershop_id
 where x.id=a and x.created_at>now()-interval '10 minutes' and b.token_hash=sha256(convert_to(t,'UTF8'))
 and agenda_ai_dashboard_private.plan_valid(x.barbershop_id)
 and agenda_ai_private.normalize_whatsapp_phone(x.client_phone) is not null
 and not exists(select 1 from agenda_ai_dashboard_private.return_optouts o where o.shop=x.barbershop_id and o.phone=agenda_ai_private.normalize_whatsapp_phone(x.client_phone))
 on conflict do nothing returning optout_token into result;
 return result;
end $$;
revoke all on function agenda_ai_dashboard_private.agenda_return_request_v2(uuid,text) from public,anon,authenticated;
grant usage on schema agenda_ai_dashboard_private to anon;
grant execute on function agenda_ai_dashboard_private.agenda_return_request_v2(uuid,text) to anon,authenticated;
create or replace function public.agenda_return_request_v2(a uuid,t text) returns uuid
language sql security invoker set search_path='' as $$select agenda_ai_dashboard_private.agenda_return_request_v2(a,t)$$;
revoke all on function public.agenda_return_request_v2(uuid,text) from public,anon,authenticated;
grant execute on function public.agenda_return_request_v2(uuid,text) to anon,authenticated;

create or replace function agenda_ai_dashboard_private.agenda_return_optout(p_token uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare r record;
begin
 select shop,phone into r from public.agenda_returns where optout_token=p_token;
 if not found then return false; end if;
 insert into agenda_ai_dashboard_private.return_optouts(shop,phone) values(r.shop,r.phone) on conflict do nothing;
 update public.agenda_returns set state='revoked',processed_at=now() where shop=r.shop and phone=r.phone and state in ('waiting','sending');
 return true;
end $$;
revoke all on function agenda_ai_dashboard_private.agenda_return_optout(uuid) from public,anon,authenticated;
grant usage on schema agenda_ai_dashboard_private to anon;
grant execute on function agenda_ai_dashboard_private.agenda_return_optout(uuid) to anon,authenticated;
create or replace function public.agenda_return_optout(p_token uuid) returns boolean
language sql security invoker set search_path='' as $$select agenda_ai_dashboard_private.agenda_return_optout(p_token)$$;
revoke all on function public.agenda_return_optout(uuid) from public,anon,authenticated;
grant execute on function public.agenda_return_optout(uuid) to anon,authenticated;

create or replace view public.agenda_due_returns with(security_invoker=true) as
 select r.appointment,r.shop,r.phone,b.name,b.slug,w.instance_name,r.consent_days,r.optout_token
 from public.agenda_returns r join public.appointments a on a.id=r.appointment and a.barbershop_id=r.shop
 join public.barbershops b on b.id=r.shop and b.active
 join public.whatsapp_connections w on w.barbershop_id=b.id and w.active and w.instance_name='ak-'||left(replace(b.id::text,'-',''),20)
 where r.state='waiting' and r.phone ~ '^[1-9][0-9]9?[0-9]{8}$'
 and a.status='completed' and a.ends_at<=now()-make_interval(days=>r.consent_days) and a.ends_at>now()-make_interval(days=>r.consent_days+2)
 and r.phone=regexp_replace(regexp_replace(a.client_phone,'[^0-9]','','g'),'^55([0-9]{10,11})$','\1')
 and agenda_ai_dashboard_private.plan_valid(r.shop)
 and not exists(select 1 from agenda_ai_dashboard_private.return_optouts o where o.shop=r.shop and o.phone=r.phone)
 and not exists(select 1 from public.appointments x where x.barbershop_id=r.shop and x.id<>a.id
 and x.status in ('confirmed','pending','completed') and (x.starts_at>a.starts_at or (x.starts_at=a.starts_at and x.id>a.id))
 and regexp_replace(regexp_replace(x.client_phone,'[^0-9]','','g'),'^55([0-9]{10,11})$','\1')=r.phone);
revoke all on public.agenda_due_returns from public,anon,authenticated;
grant select on public.agenda_due_returns to service_role;

-- Last-moment authorization, after the atomic waiting -> sending claim.
create or replace function public.agenda_return_can_send(p_appointment uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.agenda_returns r join public.appointments a on a.id=r.appointment and a.barbershop_id=r.shop
 join public.barbershops b on b.id=r.shop and b.active
 where r.appointment=p_appointment and r.state='sending' and a.status='completed'
 and agenda_ai_dashboard_private.plan_valid(r.shop)
 and not exists(select 1 from agenda_ai_dashboard_private.return_optouts o where o.shop=r.shop and o.phone=r.phone)
 and not exists(select 1 from public.appointments x where x.barbershop_id=r.shop and x.id<>a.id and x.status in ('confirmed','pending','completed') and (x.starts_at>a.starts_at or (x.starts_at=a.starts_at and x.id>a.id)) and regexp_replace(regexp_replace(x.client_phone,'[^0-9]','','g'),'^55([0-9]{10,11})$','\1')=r.phone));
$$;
revoke all on function public.agenda_return_can_send(uuid) from public,anon,authenticated;
grant execute on function public.agenda_return_can_send(uuid) to service_role;

-- Read-only aggregation, reusing the existing owner check and waitlist data.
create or replace function agenda_ai_dashboard_private.central(p_shop uuid,p_days int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare base jsonb; wait jsonb; v_start timestamptz; v_today date; free_count int; inactive_count int; activity jsonb; suggestions jsonb; suggestion_count int; returned_count int; return_value numeric;
begin
 if auth.uid() is null or not exists(select 1 from public.barbershops where id=p_shop and owner_id=auth.uid()) or p_days is null or p_days not in(0,1,7,30) then return null; end if;
 base:=agenda_ai_dashboard_private.read_dashboard(p_shop,p_days);
 wait:=public.agenda_waitlist_dashboard(p_shop);
 v_today:=(now() at time zone 'America/Sao_Paulo')::date;
 v_start:= (case when p_days=0 then date '2000-01-01' else v_today-(p_days-1) end)::timestamp at time zone 'America/Sao_Paulo';
 select count(*) into free_count from public.barbers b cross join generate_series(0,47) n
 cross join lateral (select (v_today::timestamp+n*interval '30 minutes') at time zone 'America/Sao_Paulo' as start_at) t
 cross join lateral (select min(s.duration_minutes) duration from public.services s where s.barbershop_id=p_shop and s.active and s.duration_minutes>0) s
 where b.barbershop_id=p_shop and b.active and s.duration is not null
 and agenda_waitlist_private.slot_open(p_shop,b.id,t.start_at,t.start_at+make_interval(mins=>s.duration));
 select count(*) into inactive_count from public.crm_customers c where c.barbershop_id=p_shop and c.last_visit_at<=now()-interval '15 days' and c.total_visits>0
 and not exists(select 1 from public.appointments a where a.barbershop_id=p_shop and a.status in ('pending','confirmed') and a.starts_at>now() and agenda_ai_private.normalize_whatsapp_phone(a.client_phone)=agenda_ai_private.normalize_whatsapp_phone(c.phone));
 with eligible as (select distinct on(r.phone) r.appointment id,a.client_name name, v_today-(a.ends_at at time zone 'America/Sao_Paulo')::date days,r.state
 from public.agenda_returns r join public.appointments a on a.id=r.appointment and a.barbershop_id=r.shop
 where r.shop=p_shop and r.state='waiting' and a.status='completed' and a.ends_at<=now()-make_interval(days=>r.consent_days)
 and a.ends_at>now()-make_interval(days=>r.consent_days+2)
 and not exists(select 1 from agenda_ai_dashboard_private.return_optouts o where o.shop=r.shop and o.phone=r.phone)
 and not exists(select 1 from public.appointments x where x.barbershop_id=p_shop and x.id<>a.id and x.status in ('pending','confirmed','completed') and (x.starts_at>a.starts_at or (x.starts_at=a.starts_at and x.id>a.id)) and agenda_ai_private.normalize_whatsapp_phone(x.client_phone)=r.phone)
 order by r.phone,a.ends_at desc)
 select (select count(*) from eligible),coalesce(jsonb_agg(to_jsonb(e) order by days desc,id),'[]'::jsonb) into suggestion_count,suggestions from (select * from eligible order by days desc,id limit 12)e;
 -- Observed return after accepted reminder, not proof the reminder caused it.
 -- Each appointment is counted once and overlapping waitlist attribution excluded.
 with returned as (
 select distinct on(a.id) a.id,agenda_ai_private.normalize_whatsapp_phone(a.client_phone) phone,a.price_at_booking,a.discount_amount,a.cut_subscription_id
 from public.agenda_returns r join public.appointments a on a.barbershop_id=r.shop and agenda_ai_private.normalize_whatsapp_phone(a.client_phone)=r.phone
 where r.shop=p_shop and r.state='accepted' and r.processed_at>=v_start and a.status='completed'
 and a.created_at>r.processed_at and a.created_at<=r.processed_at+interval '15 days'
 and a.starts_at>r.processed_at
 and not exists(select 1 from agenda_waitlist_private.offers o where o.recovered_appointment=a.id)
 order by a.id,r.processed_at desc)
 select count(distinct phone),coalesce(sum(greatest(0,coalesce(price_at_booking,0)-coalesce(discount_amount,0))) filter(where cut_subscription_id is null),0) into returned_count,return_value from returned;
 select coalesce(jsonb_agg(to_jsonb(e) order by at desc),'[]'::jsonb) into activity from (
 select * from (
 select recorded_at at,case outcome when 'sent' then 'Resposta da IA aceita' else 'Falha de resposta da IA' end label from agenda_ai_private.reply_events where barbershop_id=p_shop and recorded_at>=v_start
 union all select processed_at,case state when 'accepted' then 'Lembrete de retorno aceito' when 'revoked' then 'Lembrete cancelado' else 'Lembrete: '||state end from public.agenda_returns where shop=p_shop and processed_at>=v_start
 union all select o.created_at,'Lista de espera: '||o.state from agenda_waitlist_private.offers o join agenda_waitlist_private.vacancies v on v.id=o.vacancy where v.shop=p_shop and o.created_at>=v_start
 union all select created_at,'Mensagem processada pela IA' from agenda_ai_private.processed_messages where barbershop_id=p_shop and created_at>=v_start
 ) logs order by at desc limit 25)e;
 return base||jsonb_build_object('plan_valid',agenda_ai_dashboard_private.plan_valid(p_shop),'free_today',free_count,'inactive_customers',inactive_count,'return_suggestions',suggestions,'return_suggestion_count',suggestion_count,'return_clients',returned_count,'return_revenue_observed',return_value,'waitlist',wait,'activity',activity);
end $$;
revoke all on function agenda_ai_dashboard_private.central(uuid,int) from public,anon,authenticated;
grant execute on function agenda_ai_dashboard_private.central(uuid,int) to authenticated;
create or replace function public.minha_ia_kopcode(p_shop uuid,p_days int default 7)
returns jsonb language sql stable security invoker set search_path='' as $$select agenda_ai_dashboard_private.central(p_shop,p_days)$$;
revoke all on function public.minha_ia_kopcode(uuid,int) from public,anon,authenticated;
grant execute on function public.minha_ia_kopcode(uuid,int) to authenticated;
