-- Optional, per-shop recovery queue. No changes to existing WhatsApp connection or return jobs.
create schema if not exists agenda_waitlist_private;
revoke all on schema agenda_waitlist_private from public,anon,authenticated;

create table agenda_waitlist_private.settings (
 shop uuid primary key references public.barbershops(id) on delete cascade,
 enabled boolean not null default false
);
create table agenda_waitlist_private.requests (
 id uuid primary key default gen_random_uuid(),
 shop uuid not null references public.barbershops(id) on delete cascade,
 barber uuid not null references public.barbers(id) on delete cascade,
 service uuid not null references public.services(id) on delete cascade,
 day date not null, period text not null check(period in ('any','morning','afternoon','evening')),
 name text not null, phone text not null check(phone ~ '^[1-9][0-9]9[0-9]{8}$'),
 token_hash bytea not null, created_at timestamptz not null default now(),
 state text not null default 'waiting' check(state in ('waiting','offered','booked','declined','expired','failed')),
 unique(shop,phone,day)
);
create index waitlist_queue_idx on agenda_waitlist_private.requests(shop,day,barber,created_at) where state='waiting';
create table agenda_waitlist_private.vacancies(
 id uuid primary key default gen_random_uuid(),
 cancellation uuid unique not null references public.appointments(id) on delete cascade,
 shop uuid not null references public.barbershops(id) on delete cascade,
 barber uuid not null references public.barbers(id) on delete cascade,
 starts_at timestamptz not null, ends_at timestamptz not null,
 created_at timestamptz not null default now(), retry_after timestamptz not null default now(),
 state text not null default 'open' check(state in ('open','filled'))
);
create index waitlist_vacancies_idx on agenda_waitlist_private.vacancies(shop,starts_at) where state='open';
create table agenda_waitlist_private.offers(
 id uuid primary key default gen_random_uuid(),
 vacancy uuid not null references agenda_waitlist_private.vacancies(id) on delete cascade,
 request uuid not null references agenda_waitlist_private.requests(id) on delete cascade,
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '10 minutes',
 state text not null default 'sending' check(state in ('sending','accepted','uncertain','failed','expired','booked')),
 accepted_at timestamptz,
 recovered_appointment uuid unique references public.appointments(id) on delete set null,
 unique(vacancy,request)
);
create unique index waitlist_one_live_offer on agenda_waitlist_private.offers(vacancy) where state in ('sending','accepted','uncertain');
create index waitlist_offer_request_idx on agenda_waitlist_private.offers(request);
alter table agenda_waitlist_private.settings enable row level security;
alter table agenda_waitlist_private.requests enable row level security;
alter table agenda_waitlist_private.vacancies enable row level security;
alter table agenda_waitlist_private.offers enable row level security;
revoke all on all tables in schema agenda_waitlist_private from public,anon,authenticated;

create function agenda_waitlist_private.phone(p text) returns text language sql immutable set search_path='' as $$
 select regexp_replace(regexp_replace(coalesce(p,''),'[^0-9]','','g'),'^55([0-9]{11})$','\1')
$$;
create function agenda_waitlist_private.slot_open(p_shop uuid,p_barber uuid,p_start timestamptz,p_end timestamptz)
returns boolean language plpgsql stable set search_path='' as $$
declare h jsonb; t timestamp; e timestamp; zone text;
begin
 select opening_hours,coalesce(nullif(timezone,''),'America/Sao_Paulo') into h,zone from public.barbershops where id=p_shop and active;
 if not found or not exists(select 1 from public.barbers where id=p_barber and barbershop_id=p_shop and active) then return false; end if;
 t:=p_start at time zone zone; e:=p_end at time zone zone; h:=h->extract(dow from t)::int::text;
 return coalesce((h->>'enabled')::boolean,false) and not coalesce((h->'closedDates') ? t::date::text,false)
 and t::date=e::date and t::time>=(h->>'start')::time and e::time<=(h->>'end')::time
 and (not coalesce((h->>'breakEnabled')::boolean,false) or e::time<=(h->>'breakStart')::time or t::time>=(h->>'breakEnd')::time)
 and p_start>now()
 and not exists(select 1 from public.appointments a where a.barbershop_id=p_shop and a.barber_id=p_barber
 and a.status in ('pending','confirmed') and a.starts_at<p_end and a.ends_at>p_start);
exception when others then return false;
end $$;

-- Public callers may see only whether the feature is enabled and their own entries (device capability).
create function public.agenda_waitlist_status(p_slug text,p_day date,p_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s uuid; en boolean; result jsonb;
begin
 select b.id,coalesce(x.enabled,false) into s,en from public.barbershops b left join agenda_waitlist_private.settings x on x.shop=b.id where b.slug=p_slug and b.active;
 if s is null then return jsonb_build_object('enabled',false); end if;
 if p_token ~ '^[a-f0-9]{64}$' then
 select jsonb_build_object('id',r.id,'state',case when r.day<(now() at time zone 'America/Sao_Paulo')::date and r.state in ('waiting','offered') then 'expired' else r.state end,'period',r.period)
 into result from agenda_waitlist_private.requests r where r.shop=s and r.day=p_day and r.token_hash=sha256(convert_to(p_token,'UTF8')) order by r.created_at desc limit 1;
 end if;
 return jsonb_build_object('enabled',en,'entry',result);
end $$;
create function public.agenda_waitlist_join(p_slug text,p_barber uuid,p_service uuid,p_day date,p_period text,p_name text,p_phone text,p_token text,p_consent boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare s uuid; h jsonb; ph text:=agenda_waitlist_private.phone(p_phone); today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
 if p_consent is distinct from true or p_token is null or p_token !~ '^[a-f0-9]{64}$' or ph !~ '^[1-9][0-9]9[0-9]{8}$'
 or p_name is null or length(trim(p_name)) not between 2 and 100 or p_period is null or p_period not in ('any','morning','afternoon','evening')
 or p_day is null or p_day not between today and today+30 then return false; end if;
 select b.id,b.opening_hours->extract(dow from p_day)::int::text into s,h from public.barbershops b
 join agenda_waitlist_private.settings x on x.shop=b.id and x.enabled where b.slug=p_slug and b.active;
 if s is null or not coalesce((h->>'enabled')::boolean,false) or coalesce((h->'closedDates') ? p_day::text,false)
 or not exists(select 1 from public.barbers where id=p_barber and barbershop_id=s and active)
 or not exists(select 1 from public.services where id=p_service and barbershop_id=s and active) then return false; end if;
 -- Bound unsolicited abuse from a single number and cap each shop's queue.
 perform pg_advisory_xact_lock(hashtextextended('agenda-waitlist:'||ph,0));
 if exists(select 1 from agenda_waitlist_private.requests where shop=s and phone=ph and day=p_day) then
   -- Idempotent retries only from the same device; never disclose another device's details.
   return exists(select 1 from agenda_waitlist_private.requests where shop=s and phone=ph and day=p_day
     and token_hash=sha256(convert_to(p_token,'UTF8')) and state in ('waiting','offered'));
 end if;
 if (select count(*) from agenda_waitlist_private.requests where phone=ph and created_at>now()-interval '24 hours')>=5 then return false; end if;
 if (select count(*) from agenda_waitlist_private.requests where shop=s and day=p_day)>=150 then return false; end if;
 if exists(select 1 from public.appointments a where a.barbershop_id=s and a.status in ('pending','confirmed')
 and a.starts_at>now() and (a.starts_at at time zone 'America/Sao_Paulo')::date=p_day and agenda_waitlist_private.phone(a.client_phone)=ph) then return false; end if;
 insert into agenda_waitlist_private.requests(shop,barber,service,day,period,name,phone,token_hash)
 values(s,p_barber,p_service,p_day,p_period,trim(p_name),ph,sha256(convert_to(p_token,'UTF8'))) on conflict do nothing;
 return found;
end $$;
create function public.agenda_waitlist_leave(p_slug text,p_id uuid,p_token text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return false; end if;
 update agenda_waitlist_private.requests r set state='declined' from public.barbershops b
 where b.slug=p_slug and r.shop=b.id and r.id=p_id and r.token_hash=sha256(convert_to(p_token,'UTF8')) and r.state in ('waiting','offered');
 return found;
end $$;
revoke all on function public.agenda_waitlist_status(text,date,text),public.agenda_waitlist_join(text,uuid,uuid,date,text,text,text,text,boolean),public.agenda_waitlist_leave(text,uuid,text) from public,anon,authenticated;
grant execute on function public.agenda_waitlist_status(text,date,text),public.agenda_waitlist_join(text,uuid,uuid,date,text,text,text,text,boolean),public.agenda_waitlist_leave(text,uuid,text) to anon,authenticated;

create function public.agenda_waitlist_enable(p_shop uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_enabled is null or not exists(select 1 from public.barbershops where id=p_shop and owner_id=auth.uid()) then return false; end if;
 insert into agenda_waitlist_private.settings(shop,enabled) values(p_shop,p_enabled)
 on conflict(shop) do update set enabled=excluded.enabled;
 if not p_enabled then update agenda_waitlist_private.requests set state='declined' where shop=p_shop and state in ('waiting','offered'); end if;
 return true;
end $$;
create function public.agenda_waitlist_remove(p_shop uuid,p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.barbershops where id=p_shop and owner_id=auth.uid()) then return false; end if;
 update agenda_waitlist_private.requests set state='declined' where shop=p_shop and id=p_id and state in ('waiting','offered');
 return found;
end $$;
create function public.agenda_waitlist_dashboard(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'America/Sao_Paulo')::date; v jsonb;
begin
 if not exists(select 1 from public.barbershops where id=p_shop and owner_id=auth.uid()) then return null; end if;
 select jsonb_build_object(
 'enabled',coalesce((select enabled from agenda_waitlist_private.settings where shop=p_shop),false),
 'linked',exists(select 1 from public.whatsapp_connections where barbershop_id=p_shop and active and instance_name='ak-'||left(replace(p_shop::text,'-',''),20)),
 'waiting',(select count(*) from agenda_waitlist_private.requests where shop=p_shop and day>=today and state='waiting'),
 'offered',(select count(*) from agenda_waitlist_private.offers o join agenda_waitlist_private.vacancies q on q.id=o.vacancy where q.shop=p_shop and o.accepted_at is not null and o.created_at>=now()-interval '30 days'),
 'recovered',(select count(*) from agenda_waitlist_private.offers o join agenda_waitlist_private.vacancies q on q.id=o.vacancy join public.appointments a on a.id=o.recovered_appointment where q.shop=p_shop and a.barbershop_id=p_shop and a.status in ('pending','confirmed','completed') and o.created_at>=now()-interval '30 days'),
 'revenue',(select coalesce(sum(greatest(0,coalesce(a.price_at_booking,0)-coalesce(a.discount_amount,0))),0) from agenda_waitlist_private.offers o join agenda_waitlist_private.vacancies q on q.id=o.vacancy join public.appointments a on a.id=o.recovered_appointment where q.shop=p_shop and a.barbershop_id=p_shop and a.status='completed' and a.cut_subscription_id is null and o.created_at>=now()-interval '30 days'),
 'entries',coalesce((select jsonb_agg(to_jsonb(t) order by t.day,t.created_at) from (
 select r.id,r.name,r.day,r.period,r.created_at,case when r.day<today and r.state in ('waiting','offered') then 'expired' else r.state end state,b.name barber,s.name service,
 (select o.state from agenda_waitlist_private.offers o where o.request=r.id order by o.created_at desc limit 1) offer_state
 from agenda_waitlist_private.requests r join public.barbers b on b.id=r.barber join public.services s on s.id=r.service where r.shop=p_shop and r.day>=today-30
 order by (r.day>=today and r.state in ('waiting','offered')) desc,r.day,r.created_at limit 100) t),'[]'::jsonb)
 ) into v; return v;
end $$;
revoke all on function public.agenda_waitlist_enable(uuid,boolean),public.agenda_waitlist_remove(uuid,uuid),public.agenda_waitlist_dashboard(uuid) from public,anon,authenticated;
grant execute on function public.agenda_waitlist_enable(uuid,boolean),public.agenda_waitlist_remove(uuid,uuid),public.agenda_waitlist_dashboard(uuid) to authenticated;

-- Record cancelled slots only, and attribute a booking only to a compatible offer.
create function agenda_waitlist_private.capture_appointments()
returns trigger language plpgsql security definer set search_path='' as $$
declare oid uuid; rid uuid; vid uuid;
begin
 if tg_op='UPDATE' then
 if new.status='cancelled' and old.status in ('pending','confirmed') and old.starts_at>now()+interval '15 minutes'
 and exists(select 1 from agenda_waitlist_private.settings where shop=old.barbershop_id and enabled) then
 insert into agenda_waitlist_private.vacancies(cancellation,shop,barber,starts_at,ends_at)
 values(old.id,old.barbershop_id,old.barber_id,old.starts_at,old.ends_at) on conflict(cancellation) do nothing;
 end if;
 end if;
 if new.status in ('pending','confirmed','completed') then
 select o.id,r.id,v.id into oid,rid,vid from agenda_waitlist_private.offers o
 join agenda_waitlist_private.requests r on r.id=o.request join agenda_waitlist_private.vacancies v on v.id=o.vacancy
 where v.shop=new.barbershop_id and v.barber=new.barber_id and v.starts_at=new.starts_at and v.state='open'
 and r.service=new.service_id and r.phone=agenda_waitlist_private.phone(new.client_phone) and r.state='offered'
 and o.state in ('sending','accepted','uncertain') and o.expires_at>=now() and o.created_at<=now()
 order by o.created_at limit 1 for update of o;
 if oid is not null then
 update agenda_waitlist_private.offers set state='booked',recovered_appointment=new.id where id=oid;
 update agenda_waitlist_private.requests set state='booked' where id=rid;
 update agenda_waitlist_private.vacancies set state='filled' where id=vid;
 end if;
 end if;
 return new;
exception when others then
 -- Repescagem is ancillary and must never block the existing reservation flow.
 raise warning 'agenda_waitlist capture failed (SQLSTATE %)',sqlstate;
 return new;
end $$;
create trigger agenda_waitlist_capture after insert or update of status,starts_at,barber_id on public.appointments for each row execute function agenda_waitlist_private.capture_appointments();

-- Claim strictly one compatible customer per vacancy, under a database lock.
create function public.agenda_waitlist_claim()
returns jsonb language plpgsql security definer set search_path='' as $$
declare job record; oid uuid;
begin
 -- A sending outcome that was lost is uncertain; do not resend to the same customer.
 with expired as (update agenda_waitlist_private.offers set state='expired' where state in ('sending','accepted','uncertain') and expires_at<=now() returning request)
 update agenda_waitlist_private.requests r set state='expired' from expired e where r.id=e.request and r.state='offered';
 update agenda_waitlist_private.requests set state='expired' where state='waiting' and day<(now() at time zone 'America/Sao_Paulo')::date;
 select v.id vacancy,r.id request,r.phone,r.service,r.barber,v.starts_at,v.ends_at,b.name shop_name,b.slug,w.instance_name,
 s.name service_name,br.name barber_name,s.duration_minutes
 into job from agenda_waitlist_private.vacancies v join agenda_waitlist_private.settings cfg on cfg.shop=v.shop and cfg.enabled
 join public.barbershops b on b.id=v.shop and b.active join public.whatsapp_connections w on w.barbershop_id=v.shop and w.active and w.instance_name='ak-'||left(replace(v.shop::text,'-',''),20)
 join agenda_waitlist_private.requests r on r.shop=v.shop and r.barber=v.barber and r.day=(v.starts_at at time zone 'America/Sao_Paulo')::date and r.state='waiting'
 join public.services s on s.id=r.service and s.barbershop_id=v.shop and s.active
 join public.barbers br on br.id=v.barber and br.barbershop_id=v.shop and br.active
 where v.state='open' and v.retry_after<=now() and v.starts_at>now()+interval '15 minutes'
 and extract(minute from v.starts_at at time zone 'America/Sao_Paulo') in (0,30)
 and coalesce(s.duration_minutes,0)>0 and v.starts_at+make_interval(mins=>s.duration_minutes)<=v.ends_at
 and (r.period='any' or r.period=case when extract(hour from v.starts_at at time zone 'America/Sao_Paulo')<12 then 'morning' when extract(hour from v.starts_at at time zone 'America/Sao_Paulo')<18 then 'afternoon' else 'evening' end)
 and not exists(select 1 from agenda_waitlist_private.offers o where o.vacancy=v.id and o.state in ('sending','accepted','uncertain'))
 and not exists(select 1 from agenda_waitlist_private.offers o where o.vacancy=v.id and o.request=r.id)
 and not exists(select 1 from public.appointments a where a.barbershop_id=v.shop and a.status in ('pending','confirmed') and a.starts_at>now() and agenda_waitlist_private.phone(a.client_phone)=r.phone and (a.starts_at at time zone 'America/Sao_Paulo')::date=r.day)
 and agenda_waitlist_private.slot_open(v.shop,v.barber,v.starts_at,v.starts_at+make_interval(mins=>s.duration_minutes))
 order by v.starts_at,r.created_at,r.id limit 1 for update of v,r skip locked;
 if not found then return null; end if;
 insert into agenda_waitlist_private.offers(vacancy,request) values(job.vacancy,job.request) returning id into oid;
 update agenda_waitlist_private.requests set state='offered' where id=job.request;
 return to_jsonb(job)||jsonb_build_object('id',oid);
end $$;
create function public.agenda_waitlist_validate(p_offer uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from agenda_waitlist_private.offers o join agenda_waitlist_private.requests r on r.id=o.request
 join agenda_waitlist_private.vacancies v on v.id=o.vacancy join agenda_waitlist_private.settings cfg on cfg.shop=v.shop and cfg.enabled
 join public.services s on s.id=r.service and s.barbershop_id=v.shop and s.active
 join public.whatsapp_connections w on w.barbershop_id=v.shop and w.active and w.instance_name='ak-'||left(replace(v.shop::text,'-',''),20)
 where o.id=p_offer and o.state='sending' and o.expires_at>now() and r.state='offered' and v.state='open'
 and agenda_waitlist_private.slot_open(v.shop,v.barber,v.starts_at,v.starts_at+make_interval(mins=>s.duration_minutes)));
$$;
create function public.agenda_waitlist_outcome(p_offer uuid,p_state text)
returns boolean language plpgsql security definer set search_path='' as $$
declare r uuid; v uuid;
begin
 if p_state is null or p_state not in ('accepted','failed','uncertain','offline','unavailable') then return false; end if;
 select request,vacancy into r,v from agenda_waitlist_private.offers where id=p_offer and state='sending' for update;
 if not found then
   if p_state='accepted' then update agenda_waitlist_private.offers set accepted_at=coalesce(accepted_at,now()) where id=p_offer and state='booked'; return found; end if;
   return false;
 end if;
 if p_state in ('offline','unavailable') then
 delete from agenda_waitlist_private.offers where id=p_offer;
 update agenda_waitlist_private.requests set state='waiting' where id=r and state='offered';
 update agenda_waitlist_private.vacancies set retry_after=now()+interval '5 minutes' where id=v;
 else
 update agenda_waitlist_private.offers set state=p_state,accepted_at=case when p_state='accepted' then now() else accepted_at end where id=p_offer;
 if p_state='failed' then update agenda_waitlist_private.requests set state='failed' where id=r and state='offered'; end if;
 end if;
 return true;
end $$;
revoke all on function public.agenda_waitlist_claim(),public.agenda_waitlist_validate(uuid),public.agenda_waitlist_outcome(uuid,text) from public,anon,authenticated;
grant execute on function public.agenda_waitlist_claim(),public.agenda_waitlist_validate(uuid),public.agenda_waitlist_outcome(uuid,text) to service_role;

-- Same authenticated cron convention as existing Agenda returns, independent of n8n and QR pairing.
select cron.schedule('agenda-waitlist-cancelled-slots','* * * * *',$job$
 select net.http_post(
 url:='https://hfxakwkmitmjvmzzyytq.supabase.co/functions/v1/agenda-waitlist',
 headers:=jsonb_build_object('Content-Type','application/json','x-agenda-cron-token',(select decrypted_secret from vault.decrypted_secrets where name='agenda_webhook_secret')),
 body:='{}'::jsonb,timeout_milliseconds:=55000
 ) where exists(select 1 from agenda_waitlist_private.vacancies v join agenda_waitlist_private.settings c on c.shop=v.shop and c.enabled
 where v.state='open' and v.starts_at>now() and v.retry_after<=now());
$job$);
