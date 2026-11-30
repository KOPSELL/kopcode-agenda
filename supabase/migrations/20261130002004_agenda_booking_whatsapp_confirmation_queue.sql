-- Copied from production migration '20261130002004'.
-- Each NEW booking gets one transactional WhatsApp acknowledgement; no old bookings are backfilled.
-- Existing reminder RPCs / schema are created by the prior reminder migration.
create schema if not exists agenda_reminders_private;
create table if not exists agenda_reminders_private.booking_dispatch (
  appointment_id uuid primary key references public.appointments(id) on delete cascade,
  shop_id uuid not null references public.barbershops(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','processing','sent','dead')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create index if not exists booking_dispatch_pending_idx
  on agenda_reminders_private.booking_dispatch (status,next_attempt_at) where status='pending';
revoke all on agenda_reminders_private.booking_dispatch from public,anon,authenticated;
revoke all on schema agenda_reminders_private from public,anon,authenticated;

CREATE OR REPLACE FUNCTION agenda_reminders_private.enqueue_booking_confirmation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status in ('pending','confirmed') and new.starts_at > now() then
    insert into agenda_reminders_private.booking_dispatch(appointment_id,shop_id)
    values(new.id,new.barbershop_id)
    on conflict (appointment_id) do nothing;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.agenda_booking_claim_due(p_limit integer DEFAULT 8)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare jobs jsonb;
begin
  -- Recover calls interrupted after claiming, without immediately duplicating a slow send.
  update agenda_reminders_private.booking_dispatch d
     set status='pending', next_attempt_at=now()+interval '1 minute',
         last_error='Retentativa após processamento interrompido'
   where d.status='processing' and d.attempts<5
     and d.claimed_at < now()-interval '3 minutes';

  update agenda_reminders_private.booking_dispatch d
     set status='dead', last_error=coalesce(d.last_error,'Limite de tentativas')
   where d.status in ('pending','processing')
     and (d.attempts>=5 or d.created_at<now()-interval '6 hours');

  with candidates as (
    select d.appointment_id from agenda_reminders_private.booking_dispatch d
    join public.appointments a on a.id=d.appointment_id and a.barbershop_id=d.shop_id
    join public.barbershops b on b.id=d.shop_id and b.active
    join public.whatsapp_connections w on w.barbershop_id=d.shop_id and w.active
      and w.instance_name='ak-'||left(replace(d.shop_id::text,'-',''),20)
    where d.status='pending' and d.attempts<5 and d.next_attempt_at<=now()
      and d.created_at>=now()-interval '6 hours'
      and a.status in ('pending','confirmed') and a.starts_at>now()
    order by d.created_at,d.appointment_id
    limit least(greatest(coalesce(p_limit,8),1),20)
    for update of d skip locked
  ), claimed as (
    update agenda_reminders_private.booking_dispatch d
       set status='processing', attempts=d.attempts+1, claimed_at=now(),last_error=null
      from candidates c where d.appointment_id=c.appointment_id
    returning d.appointment_id,d.shop_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'appointment_id', c.appointment_id, 'shop_id', c.shop_id,
    'starts_at',a.starts_at, 'booking_status',a.status,
    'shop_name',b.name,'shop_slug',b.slug,'address',b.address,
    'timezone',coalesce(nullif(b.timezone,''),'America/Sao_Paulo'),
    'instance',w.instance_name,'client_name',a.client_name,'phone',a.client_phone,
    'barber_name',br.name,'service_name',s.name
  )), '[]'::jsonb) into jobs
  from claimed c
  join public.appointments a on a.id=c.appointment_id and a.barbershop_id=c.shop_id
     and a.status in ('pending','confirmed') and a.starts_at>now()
  join public.barbershops b on b.id=c.shop_id and b.active
  join public.whatsapp_connections w on w.barbershop_id=c.shop_id and w.active
     and w.instance_name='ak-'||left(replace(c.shop_id::text,'-',''),20)
  join public.barbers br on br.id=a.barber_id and br.barbershop_id=c.shop_id
  join public.services s on s.id=a.service_id and s.barbershop_id=c.shop_id;
  return jobs;
end;
$function$;

CREATE OR REPLACE FUNCTION public.agenda_booking_finish(p_appointment_id uuid, p_success boolean, p_error text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 update agenda_reminders_private.booking_dispatch d
 set status=case when p_success then 'sent'
                 when d.attempts>=5 then 'dead' else 'pending' end,
     sent_at=case when p_success then now() else null end,
     next_attempt_at=case when p_success then d.next_attempt_at
                          else now()+interval '4 minutes' end,
     last_error=case when p_success then null
                     else left(coalesce(p_error,'Falha no envio'),180) end
 where d.appointment_id=p_appointment_id and d.status='processing';
end;
$function$;

drop trigger if exists trg_agenda_booking_whatsapp on public.appointments;
create trigger trg_agenda_booking_whatsapp
after insert on public.appointments for each row
execute function agenda_reminders_private.enqueue_booking_confirmation();

revoke all on function agenda_reminders_private.enqueue_booking_confirmation() from public,anon,authenticated;
revoke all on function public.agenda_booking_claim_due(integer) from public,anon,authenticated;
revoke all on function public.agenda_booking_finish(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.agenda_booking_claim_due(integer) to service_role;
grant execute on function public.agenda_booking_finish(uuid,boolean,text) to service_role;

-- Keep one scheduler and allow enough wall time for Evolution API dispatch.
select cron.schedule(
 'agenda-lembrete-corte-1min', '* * * * *',
 $cron$
 select net.http_post(
    url:='https://hfxakwkmitmjvmzzyytq.supabase.co/functions/v1/appointment-whatsapp-reminder',
    headers:=jsonb_build_object(
       'Content-Type','application/json',
       'x-agenda-cron-token',(select decrypted_secret from vault.decrypted_secrets where name='agenda_webhook_secret')
    ),
    body:='{}'::jsonb,
    timeout_milliseconds:=90000
 ) as request_id;
 $cron$
);
