begin;
create or replace function public.cut_subscription_customer_status(p_slug text,p_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if p_token !~ '^[a-f0-9]{64}$' then return '[]'::jsonb; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'plan_id',s.plan_id,'plan_name',p.name,'status',case when s.status='active' and s.ends_at<=now() then 'expired' else s.status end,'cuts_limit',s.cuts_limit,'used',(select count(*) from public.appointments a where a.cut_subscription_id=s.id and a.status not in ('cancelled','no_show')),'ends_at',s.ends_at,'payment_method',s.payment_method) order by s.requested_at desc),'[]'::jsonb)
 from public.cut_subscriptions s join public.cut_subscription_plans p on p.id=s.plan_id join public.barbershops b on b.id=s.barbershop_id
 where b.slug=lower(trim(p_slug)) and b.active and s.token_hash=sha256(convert_to(p_token,'UTF8')));
end;
$fn$;
commit;