-- Mercado Pago: production checkout hardening, activate plans only after authoritative payment verification.
drop policy if exists "Owners manage own subscription" on public.shop_subscriptions;
drop policy if exists "shop_subscriptions_owner_read" on public.shop_subscriptions;
create policy "shop_subscriptions_owner_read" on public.shop_subscriptions for select to authenticated
using (exists(select 1 from public.barbershops b where b.id=barbershop_id and b.owner_id=(select auth.uid())));
revoke insert,update,delete,truncate,trigger,references on public.shop_subscriptions from anon,authenticated;
revoke insert,update,delete,truncate,trigger,references on public.subscriptions from anon,authenticated;
revoke insert,update,delete,truncate,trigger,references on public.agenda_payment_orders from anon,authenticated;

alter table public.agenda_payment_orders add column if not exists payment_id text unique;
alter table public.agenda_payment_orders add column if not exists updated_at timestamptz not null default now();
alter table public.agenda_payment_orders add column if not exists last_error text;
create index if not exists agenda_payment_orders_shop_recent_idx
 on public.agenda_payment_orders(barbershop_id,created_at desc);

CREATE OR REPLACE FUNCTION public.agenda_mp_credit_verified_payment(p_order_id uuid, p_payment_id text, p_amount_cents integer, p_currency text, p_live_mode boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.agenda_payment_orders%rowtype;
begin
 if auth.role() <> 'service_role' then raise exception 'Not authorized'; end if;
 if p_payment_id !~ '^[0-9]{1,24}$' or p_currency <> 'BRL' or p_live_mode is not true then
   return false;
 end if;
 select * into o from public.agenda_payment_orders where id=p_order_id for update;
 if not found or o.mode <> 'live' or p_amount_cents <> o.amount_cents
   or o.status not in ('pending','approved') then return false; end if;
 if o.status='approved' then return o.payment_id=p_payment_id; end if;
 update public.agenda_payment_orders set status='approved',payment_id=p_payment_id,
  credited_at=now(),updated_at=now(),last_error=null where id=o.id;
 insert into public.shop_subscriptions(
   barbershop_id,plan_code,status,trial_started_at,trial_ends_at,
   current_period_end,current_period_ends_at,payment_provider
 ) values (
   o.barbershop_id,o.plan_code,'active',now(),now(),
   now()+interval '30 days',now()+interval '30 days','mercado_pago'
 )
 on conflict (barbershop_id) do update
 set plan_code=excluded.plan_code,status='active',
     current_period_end=greatest(coalesce(public.shop_subscriptions.current_period_end,now()),now())+interval '30 days',
     current_period_ends_at=greatest(coalesce(public.shop_subscriptions.current_period_end,now()),now())+interval '30 days',
     payment_provider='mercado_pago',updated_at=now();
 return true;
end;
$function$;

revoke all on function public.agenda_mp_credit_verified_payment(uuid,text,integer,text,boolean) from public,anon,authenticated;
grant execute on function public.agenda_mp_credit_verified_payment(uuid,text,integer,text,boolean) to service_role;
