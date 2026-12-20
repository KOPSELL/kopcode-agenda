create table public.ak_rewards (
 shop uuid primary key references public.barbershops on delete cascade,
 enabled boolean not null default false, goal int not null check(goal between 2 and 100),
 prize text not null check(length(prize) between 1 and 100), services uuid[] not null default '{}'
);
create table public.ak_stamps (
 appointment uuid primary key, ticket uuid not null unique default gen_random_uuid(),
 shop uuid not null references public.barbershops on delete cascade,
 customer uuid not null, stamp int not null, goal int not null, prize text not null,
 created timestamptz not null default clock_timestamp(), redeemed timestamptz,
 state text not null default 'queued', attempt timestamptz default now(), tries int default 1
);
create index ak_stamps_history on public.ak_stamps(shop,customer,created desc);
alter table public.ak_rewards enable row level security;
alter table public.ak_stamps enable row level security;
revoke all on public.ak_rewards,public.ak_stamps from public,anon,authenticated;
grant all on public.ak_rewards,public.ak_stamps to service_role;
create function public.ak_reward_panel(s uuid, settings jsonb default null, redeem uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ids uuid[];
begin
 if not exists(select 1 from public.barbershops where id=s and owner_id=auth.uid()) then raise exception 'Acesso restrito ao proprietário';end if;
 if settings is not null then
  ids:=array(select value::uuid from jsonb_array_elements_text(settings->'services'));
  if exists(select 1 from unnest(ids) i where not exists(select 1 from public.services where id=i and barbershop_id=s)) then raise exception 'Serviço inválido';end if;
  insert into public.ak_rewards(shop,enabled,goal,prize,services) values(s,(settings->>'enabled')::boolean,(settings->>'goal')::int,btrim(settings->>'prize'),ids)
  on conflict(shop) do update set enabled=excluded.enabled,goal=excluded.goal,prize=excluded.prize,services=excluded.services;
  if not (settings->>'enabled')::boolean then update public.ak_stamps set state='paused' where shop=s and state='queued';end if;
 end if;
 if redeem is not null then
  update public.ak_stamps set redeemed=now() where appointment=redeem and shop=s and stamp=goal and redeemed is null;
  if not found then raise exception 'Prêmio indisponível ou já entregue';end if;
 end if;
 return jsonb_build_object('config',(select to_jsonb(r) from public.ak_rewards r where r.shop=s),
 'progress',(select jsonb_object_agg(customer,jsonb_build_object('stamp',stamp%goal,'state',state)) from
 (select distinct on(customer) * from public.ak_stamps where shop=s order by customer,created desc) z),
 'prizes',(select coalesce(jsonb_agg(jsonb_build_object('id',appointment,'customer',customer,'prize',prize,'created',created) order by created),'[]') from public.ak_stamps where shop=s and stamp=goal and redeemed is null));
end $$;
revoke execute on function public.ak_reward_panel(uuid,jsonb,uuid) from public,anon;
grant execute on function public.ak_reward_panel(uuid,jsonb,uuid) to authenticated;
create function public.ak_notify_stamp() returns trigger language plpgsql security definer set search_path='' as $$
declare cfg public.ak_rewards; cid uuid; n int; job uuid;
begin
 if new.status<>'completed' or not coalesce(new.loyalty_points_awarded,false) then return new;end if;
 if tg_op='UPDATE' and (old.status='completed' or old.loyalty_points_awarded is true) then return new;end if;
 select * into cfg from public.ak_rewards where shop=new.barbershop_id and enabled;
 if not found or (cardinality(cfg.services)>0 and not coalesce(new.service_id=any(cfg.services),false)) then return new;end if;
 select id into cid from public.crm_customers where barbershop_id=cfg.shop and phone=regexp_replace(new.client_phone,'[^0-9]','','g') for update;
 if cid is null then return new;end if;
 select stamp%goal into n from public.ak_stamps where shop=cfg.shop and customer=cid order by created desc limit 1;
 insert into public.ak_stamps(appointment,shop,customer,stamp,goal,prize)
 values(new.id,cfg.shop,cid,least(cfg.goal,coalesce(n,0)+1),cfg.goal,cfg.prize)
 on conflict(appointment) do nothing returning ticket into job;
 if job is not null then
  begin
   perform net.http_post(url:='https://kopcode-n8n.hfgdld.easypanel.host/webhook/agenda-fidelidade-debe2529-bb6f-414c-b761-31cafe3cbe84',body:=jsonb_build_object('ticket',job));
  exception when others then raise warning 'Fidelidade pendente';end;
 end if;
 return new;
end $$;
create trigger ak_fidelity_completed after insert or update of status on public.appointments for each row execute function public.ak_notify_stamp();
select cron.schedule('ak-rewards-retry','*/5 * * * *',$job$
 with jobs as (update public.ak_stamps set attempt=now(),tries=tries+1 where state='queued' and tries<6 and attempt<now()-interval '4 minutes' and created>now()-interval '1 hour' returning ticket)
 select net.http_post(url:='https://kopcode-n8n.hfgdld.easypanel.host/webhook/agenda-fidelidade-debe2529-bb6f-414c-b761-31cafe3cbe84',body:=jsonb_build_object('ticket',ticket)) from jobs;
 update public.ak_stamps set state='failed' where state='queued' and (created<now()-interval '1 hour' or (tries>=6 and attempt<now()-interval '4 minutes'));
$job$);