create table public.agenda_returns(
 appointment uuid primary key references public.appointments on delete cascade,
 shop uuid not null references public.barbershops on delete cascade,
 phone text not null, state text not null default 'waiting', processed_at timestamptz);
alter table public.agenda_returns enable row level security;
revoke all on public.agenda_returns from public,anon,authenticated;
grant all on public.agenda_returns to service_role;
create function public.agenda_return_request(a uuid,t text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if length(t)<20 then return false; end if;
 insert into public.agenda_returns(appointment,shop,phone)
 select x.id,x.barbershop_id,regexp_replace(regexp_replace(x.client_phone,'[^0-9]','','g'),'^55([0-9]{10,11})$','\1')
 from public.appointments x join kopcode_customer_private.booking_access b on b.appointment_id=x.id and b.shop_id=x.barbershop_id
 where x.id=a and x.created_at>now()-interval '10 minutes' and b.token_hash=sha256(convert_to(t,'UTF8'))
 on conflict do nothing;
 return found;
end $$;
grant execute on function public.agenda_return_request(uuid,text) to anon,authenticated;
create view public.agenda_due_returns with (security_invoker=true) as
 select r.appointment,r.shop,r.phone,b.name,b.slug,w.instance_name
 from public.agenda_returns r join public.appointments a on a.id=r.appointment and a.barbershop_id=r.shop
 join public.barbershops b on b.id=r.shop and b.active
 join public.whatsapp_connections w on w.barbershop_id=b.id and w.active and w.instance_name='ak-'||left(replace(b.id::text,'-',''),20)
 where r.state='waiting' and r.phone ~ '^[1-9][0-9]9?[0-9]{8}$'
 and a.status='completed' and a.ends_at<=now()-interval '30 days' and a.ends_at>now()-interval '32 days'
 and r.phone=regexp_replace(regexp_replace(a.client_phone,'[^0-9]','','g'),'^55([0-9]{10,11})$','\1')
 and not exists(select 1 from public.appointments x where x.barbershop_id=r.shop and x.id<>a.id
 and x.status in ('confirmed','pending','completed') and (x.starts_at>a.starts_at or (x.starts_at=a.starts_at and x.id>a.id))
 and regexp_replace(regexp_replace(x.client_phone,'[^0-9]','','g'),'^55([0-9]{10,11})$','\1')=r.phone);
revoke all on public.agenda_due_returns from public,anon,authenticated;
grant select on public.agenda_due_returns to service_role;
create function public.agenda_brief(s uuid,week_offset int default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 d date:=date_trunc('week',now() at time zone 'America/Sao_Paulo')::date+7*week_offset;
 totals jsonb;
begin
 if not exists(select 1 from public.barbershops where id=s and owner_id=auth.uid()) or week_offset not between -52 and 0 then return null; end if;
 totals:=public.owner_report_totals(s,d,d+6);
 return jsonb_build_object('start',d,'finish',d+6,'revenue',(totals->>'services')::numeric+(totals->>'products')::numeric+(totals->>'subs')::numeric,
 'bookings',count(*) filter(where status<>'cancelled'),'completed',count(*) filter(where status='completed'),
 'cancelled',count(*) filter(where status='cancelled'),'open',count(*) filter(where status in ('confirmed','pending')),
 'linked',exists(select 1 from public.whatsapp_connections where barbershop_id=s and active),
 'failed',(select count(*) from agenda_reminders_private.booking_dispatch where shop_id=s and status='dead' and created_at>now()-interval '7 days'),
 'returns',(select count(*) from public.agenda_returns where shop=s and state='accepted' and (processed_at at time zone 'America/Sao_Paulo')::date between d and d+6))
 from public.appointments where barbershop_id=s and (starts_at at time zone 'America/Sao_Paulo')::date between d and d+6;
end $$;
revoke all on function public.agenda_brief(uuid,int) from public,anon;
grant execute on function public.agenda_brief(uuid,int) to authenticated;
select cron.schedule('agenda-retorno-30-dias','*/10 12-21 * * *',$job$ select net.http_post(url:='https://hfxakwkmitmjvmzzyytq.supabase.co/functions/v1/agenda-return',headers:=jsonb_build_object('Content-Type','application/json','x-agenda-cron-token',(select decrypted_secret from vault.decrypted_secrets where name='agenda_webhook_secret')),body:='{}'::jsonb,timeout_milliseconds:=90000) as id where exists(select 1 from public.agenda_due_returns); $job$);