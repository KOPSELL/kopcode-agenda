begin;
create table if not exists public.cut_subscription_plans(
 id uuid primary key default gen_random_uuid(),
 barbershop_id uuid not null references public.barbershops(id) on delete cascade,
 name text not null check(length(btrim(name)) between 2 and 100),
 description text,
 price numeric(12,2) not null check(price>=0),
 cuts_per_month integer not null check(cuts_per_month between 1 and 100),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 unique(id,barbershop_id)
);
create table if not exists public.cut_subscriptions(
 id uuid primary key default gen_random_uuid(),
 barbershop_id uuid not null references public.barbershops(id) on delete cascade,
 plan_id uuid not null,
 client_name text not null,
 client_phone text not null,
 token_hash bytea not null,
 payment_method text not null check(payment_method in ('dinheiro','pix','cartao_presencial')),
 status text not null default 'pending' check(status in ('pending','active','expired','cancelled')),
 price_paid numeric(12,2) not null,
 cuts_limit integer not null,
 requested_at timestamptz not null default now(),
 activated_at timestamptz,
 ends_at timestamptz,
 confirmed_by uuid,
 foreign key(plan_id,barbershop_id) references public.cut_subscription_plans(id,barbershop_id)
);
alter table public.appointments add column if not exists cut_subscription_id uuid references public.cut_subscriptions(id);
create index if not exists idx_cut_subscriptions_shop on public.cut_subscriptions(barbershop_id,status);
create index if not exists idx_cut_appointments_usage on public.appointments(cut_subscription_id,status) where cut_subscription_id is not null;
alter table public.cut_subscription_plans enable row level security;
alter table public.cut_subscriptions enable row level security;
revoke all on public.cut_subscription_plans,public.cut_subscriptions from anon,authenticated;
create or replace function public.cut_subscription_staff_shop(p_shop uuid)
returns boolean language sql stable security definer set search_path='' as $fn$
 select auth.uid() is not null and (exists(select 1 from public.barbershops b where b.id=p_shop and b.owner_id=(select auth.uid()))
 or exists(select 1 from public.barbers b where b.barbershop_id=p_shop and b.user_id=(select auth.uid()) and b.active));
$fn$;
revoke all on function public.cut_subscription_staff_shop(uuid) from public,anon;
grant execute on function public.cut_subscription_staff_shop(uuid) to authenticated;

create or replace function public.cut_subscription_public_plans(p_slug text)
returns jsonb language sql stable security definer set search_path='' as $fn$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,'price',p.price,'cuts_per_month',p.cuts_per_month) order by p.price,p.name),'[]'::jsonb)
 from public.cut_subscription_plans p join public.barbershops b on b.id=p.barbershop_id
 where b.slug=lower(trim(p_slug)) and b.active and p.active;
$fn$;
revoke all on function public.cut_subscription_public_plans(text) from public;
grant execute on function public.cut_subscription_public_plans(text) to anon,authenticated;

create or replace function public.cut_subscription_staff_list(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if not public.cut_subscription_staff_shop(p_shop) then raise exception 'Acesso negado' using errcode='42501'; end if;
 return jsonb_build_object(
  'plans',(select coalesce(jsonb_agg(to_jsonb(p) order by p.created_at desc),'[]'::jsonb) from public.cut_subscription_plans p where p.barbershop_id=p_shop),
  'subscriptions',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'plan_id',s.plan_id,'plan_name',p.name,'client_name',s.client_name,'client_phone',s.client_phone,'payment_method',s.payment_method,'status',case when s.status='active' and s.ends_at<=now() then 'expired' else s.status end,'price_paid',s.price_paid,'cuts_limit',s.cuts_limit,'requested_at',s.requested_at,'activated_at',s.activated_at,'ends_at',s.ends_at,'used',(select count(*) from public.appointments a where a.cut_subscription_id=s.id and a.status not in ('cancelled','no_show')))) order by s.requested_at desc),'[]'::jsonb)
   from public.cut_subscriptions s join public.cut_subscription_plans p on p.id=s.plan_id where s.barbershop_id=p_shop)
 );
end;
$fn$;
revoke all on function public.cut_subscription_staff_list(uuid) from public,anon;
grant execute on function public.cut_subscription_staff_list(uuid) to authenticated;

create or replace function public.cut_subscription_save_plan(p_shop uuid,p_id uuid,p_name text,p_description text,p_price numeric,p_cuts integer,p_active boolean)
returns uuid language plpgsql security definer set search_path='' as $fn$
declare v_id uuid;
begin
 if not exists(select 1 from public.barbershops b where b.id=p_shop and b.owner_id=(select auth.uid())) then raise exception 'Somente o responsável pode configurar planos' using errcode='42501'; end if;
 if length(btrim(coalesce(p_name,''))) not between 2 and 100 or p_price is null or p_price<0 or p_price>100000 or p_cuts not between 1 and 100 then raise exception 'Dados do plano inválidos'; end if;
 if p_id is null then
 insert into public.cut_subscription_plans(barbershop_id,name,description,price,cuts_per_month,active)
 values(p_shop,btrim(p_name),nullif(btrim(coalesce(p_description,'')),''),p_price,p_cuts,coalesce(p_active,true)) returning id into v_id;
 else
 update public.cut_subscription_plans set name=btrim(p_name),description=nullif(btrim(coalesce(p_description,'')),''),price=p_price,cuts_per_month=p_cuts,active=coalesce(p_active,true)
 where id=p_id and barbershop_id=p_shop returning id into v_id;
 if v_id is null then raise exception 'Plano não encontrado'; end if;
 end if;
 return v_id;
end;
$fn$;
revoke all on function public.cut_subscription_save_plan(uuid,uuid,text,text,numeric,integer,boolean) from public,anon;
grant execute on function public.cut_subscription_save_plan(uuid,uuid,text,text,numeric,integer,boolean) to authenticated;

create or replace function public.cut_subscription_request(p_slug text,p_plan uuid,p_name text,p_phone text,p_token text,p_method text)
returns uuid language plpgsql security definer set search_path='' as $fn$
declare v_plan public.cut_subscription_plans%rowtype;v_name text;v_phone text;v_id uuid;
begin
 if p_token !~ '^[a-f0-9]{64}$' then raise exception 'Identificação de cliente inválida'; end if;
 v_name:=btrim(coalesce(p_name,''));v_phone:=regexp_replace(coalesce(p_phone,''),'[^0-9]','','g');
 if length(v_name) not between 2 and 100 or v_phone !~ '^[1-9][0-9]{9,10}$' then raise exception 'Informe seu nome e WhatsApp com DDD'; end if;
 if p_method not in ('dinheiro','pix','cartao_presencial') then raise exception 'Forma de pagamento inválida'; end if;
 select p.* into v_plan from public.cut_subscription_plans p join public.barbershops b on b.id=p.barbershop_id
 where b.slug=lower(trim(p_slug)) and b.active and p.active and p.id=p_plan;
 if not found then raise exception 'Plano não disponível'; end if;
 if exists(select 1 from public.cut_subscriptions s where s.barbershop_id=v_plan.barbershop_id and s.token_hash=sha256(convert_to(p_token,'UTF8')) and (s.status='pending' or s.status='active' and s.ends_at>now())) then
 raise exception 'Você já tem uma solicitação pendente ou uma assinatura ativa'; end if;
 insert into public.cut_subscriptions(barbershop_id,plan_id,client_name,client_phone,token_hash,payment_method,price_paid,cuts_limit)
 values(v_plan.barbershop_id,v_plan.id,v_name,v_phone,sha256(convert_to(p_token,'UTF8')),p_method,v_plan.price,v_plan.cuts_per_month) returning id into v_id;
 return v_id;
end;
$fn$;
revoke all on function public.cut_subscription_request(text,uuid,text,text,text,text) from public;
grant execute on function public.cut_subscription_request(text,uuid,text,text,text,text) to anon,authenticated;

create or replace function public.cut_subscription_customer_status(p_slug text,p_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if p_token !~ '^[a-f0-9]{64}$' then return '[]'::jsonb; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'plan_name',p.name,'status',case when s.status='active' and s.ends_at<=now() then 'expired' else s.status end,'cuts_limit',s.cuts_limit,'used',(select count(*) from public.appointments a where a.cut_subscription_id=s.id and a.status not in ('cancelled','no_show')),'ends_at',s.ends_at,'payment_method',s.payment_method) order by s.requested_at desc),'[]'::jsonb)
 from public.cut_subscriptions s join public.cut_subscription_plans p on p.id=s.plan_id join public.barbershops b on b.id=s.barbershop_id
 where b.slug=lower(trim(p_slug)) and b.active and s.token_hash=sha256(convert_to(p_token,'UTF8')));
end;
$fn$;
revoke all on function public.cut_subscription_customer_status(text,text) from public;
grant execute on function public.cut_subscription_customer_status(text,text) to anon,authenticated;

create or replace function public.cut_subscription_confirm(p_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_s public.cut_subscriptions%rowtype;
begin
 select * into v_s from public.cut_subscriptions where id=p_id for update;
 if not found or not public.cut_subscription_staff_shop(v_s.barbershop_id) then raise exception 'Assinatura não encontrada ou acesso negado' using errcode='42501'; end if;
 if p_action='activate' then
   if v_s.status<>'pending' then raise exception 'Somente assinaturas pendentes podem ser ativadas'; end if;
   if exists(select 1 from public.cut_subscriptions x where x.id<>v_s.id and x.barbershop_id=v_s.barbershop_id and x.client_phone=v_s.client_phone and x.status='active' and x.ends_at>now()) then raise exception 'Cliente já possui uma assinatura ativa'; end if;
   update public.cut_subscriptions set status='active',activated_at=now(),ends_at=now()+interval '30 days',confirmed_by=auth.uid() where id=p_id;
 elsif p_action='cancel' then
   if v_s.status not in ('pending','active') then raise exception 'Assinatura já encerrada'; end if;
   update public.cut_subscriptions set status='cancelled' where id=p_id;
 else raise exception 'Ação inválida';
 end if;
 return jsonb_build_object('ok',true);
end;
$fn$;
revoke all on function public.cut_subscription_confirm(uuid,text) from public,anon;
grant execute on function public.cut_subscription_confirm(uuid,text) to authenticated;

create or replace function public.cut_subscription_book(p_slug text,p_subscription uuid,p_token text,p_barber uuid,p_service uuid,p_starts_at timestamptz)
returns uuid language plpgsql security definer set search_path='' as $fn$
declare v_s public.cut_subscriptions%rowtype;v_service public.services%rowtype;v_id uuid;v_used integer;
begin
 if p_token !~ '^[a-f0-9]{64}$' then raise exception 'Identificação inválida'; end if;
 select s.* into v_s from public.cut_subscriptions s join public.barbershops b on b.id=s.barbershop_id
 where s.id=p_subscription and b.slug=lower(trim(p_slug)) and b.active
 and s.token_hash=sha256(convert_to(p_token,'UTF8')) for update of s;
 if not found or v_s.status<>'active' or now()>=v_s.ends_at then raise exception 'Assinatura não está ativa'; end if;
 select count(*) into v_used from public.appointments a where a.cut_subscription_id=v_s.id and a.status not in ('cancelled','no_show');
 if v_used>=v_s.cuts_limit then raise exception 'Limite de cortes da assinatura atingido'; end if;
 select * into v_service from public.services where id=p_service and barbershop_id=v_s.barbershop_id and active;
 if not found then raise exception 'Serviço indisponível'; end if;
 if not exists(select 1 from public.barbers where id=p_barber and barbershop_id=v_s.barbershop_id and active) then raise exception 'Barbeiro indisponível'; end if;
 if p_starts_at<=now() or p_starts_at>=v_s.ends_at then raise exception 'O agendamento deve ocorrer durante a validade da assinatura'; end if;
 insert into public.appointments(barbershop_id,barber_id,service_id,client_name,client_phone,starts_at,ends_at,status,price_at_booking,cut_subscription_id)
 values(v_s.barbershop_id,p_barber,v_service.id,v_s.client_name,v_s.client_phone,p_starts_at,p_starts_at+make_interval(mins=>v_service.duration_minutes),'confirmed',0,v_s.id) returning id into v_id;
 return v_id;
exception when exclusion_violation then raise exception 'Esse horário já está ocupado';
end;
$fn$;
revoke all on function public.cut_subscription_book(text,uuid,text,uuid,uuid,timestamptz) from public;
grant execute on function public.cut_subscription_book(text,uuid,text,uuid,uuid,timestamptz) to anon,authenticated;

create or replace function public.cut_subscription_guard()
returns trigger language plpgsql security definer set search_path='' as $fn$
declare v_s public.cut_subscriptions%rowtype;
begin
 if tg_op='UPDATE' and new.cut_subscription_id is distinct from old.cut_subscription_id then raise exception 'Assinatura do agendamento não pode ser alterada'; end if;
 if new.cut_subscription_id is null then return new; end if;
 select * into v_s from public.cut_subscriptions where id=new.cut_subscription_id;
 if not found or v_s.barbershop_id<>new.barbershop_id or v_s.client_phone<>new.client_phone then raise exception 'Assinatura incompatível com o agendamento'; end if;
 if tg_op='INSERT' and (v_s.status<>'active' or new.starts_at>v_s.ends_at or new.starts_at<v_s.activated_at) then raise exception 'Assinatura inativa ou fora do período'; end if;
 new.price_at_booking:=0;
 return new;
end;
$fn$;
drop trigger if exists trg_cut_subscription_guard on public.appointments;
create trigger trg_cut_subscription_guard before insert or update of cut_subscription_id,price_at_booking on public.appointments for each row execute function public.cut_subscription_guard();
commit;