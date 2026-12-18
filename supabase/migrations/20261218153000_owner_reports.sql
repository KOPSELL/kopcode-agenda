create table public.owner_reports(
 shop uuid primary key references public.barbershops on delete cascade,
 uid uuid not null, phone text, pin text, expires timestamptz, tries int default 0,
 daily boolean default false, weekly boolean default false, monthly boolean default false,
 at_time text default '08:00', weekday int default 1, last_test timestamptz
);
create table public.owner_report_log(
 shop uuid references public.barbershops on delete cascade, uid uuid not null,
 kind text, period date, created timestamptz default now(), status text default 'Processando',
 primary key(shop,kind,period)
);
alter table public.owner_reports enable row level security;
alter table public.owner_report_log enable row level security;
revoke all on public.owner_reports,public.owner_report_log from anon,authenticated,public;
grant all on public.owner_reports,public.owner_report_log to service_role;
create function public.owner_report_totals(s uuid, d date, e date) returns jsonb
language sql stable set search_path=public as $$
with a as (
 select greatest(0, coalesce(a.price_at_booking,v.price,0)-coalesce(a.discount_amount,0)) as amount,
 coalesce(b.commission_percent,0) pct
 from appointments a left join services v on v.id=a.service_id and v.barbershop_id=s
 left join barbers b on b.id=a.barber_id and b.barbershop_id=s
 where a.barbershop_id=s and a.status='completed' and (a.starts_at at time zone 'America/Sao_Paulo')::date between d and e
), p as (select * from product_sales where barbershop_id=s and (created_at at time zone 'America/Sao_Paulo')::date between d and e)
select jsonb_build_object('count',count(*),'services',coalesce(sum(amount),0),'commission',round(coalesce(sum(amount*pct/100.0),0),2),
'products',coalesce((select sum(total) from p),0),'cost',coalesce((select sum(cost_at_sale*quantity) from p),0),
'expenses',coalesce((select sum(amount) from shop_expenses where barbershop_id=s and expense_date between d and e),0),
'subs',coalesce((select sum(price_paid) from cut_subscriptions where barbershop_id=s and (activated_at at time zone 'America/Sao_Paulo')::date between d and e),0)) from a
$$;
revoke execute on function public.owner_report_totals(uuid,date,date) from public,anon,authenticated;
grant execute on function public.owner_report_totals(uuid,date,date) to service_role;
select cron.schedule('agenda-owner-reports','* * * * *',$job$
select net.http_post(url:='https://hfxakwkmitmjvmzzyytq.supabase.co/functions/v1/owner-reports',headers:=jsonb_build_object('Content-Type','application/json','x-agenda-cron-token',(select decrypted_secret from vault.decrypted_secrets where name='agenda_webhook_secret')),body:='{}'::jsonb,timeout_milliseconds:=90000) as id where exists (select 1 from public.owner_reports where pin is null and (daily or weekly or monthly) and at_time=to_char(now() at time zone 'America/Sao_Paulo','HH24:MI'));
$job$);