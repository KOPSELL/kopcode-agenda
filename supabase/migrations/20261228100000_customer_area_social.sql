-- The public URL is optional and limited to an Instagram profile.
alter table public.barbershops add column if not exists instagram_url text;
alter table public.barbershops add constraint barbershops_instagram_profile_check check (
 instagram_url is null or instagram_url ~ '^https://www\.instagram\.com/[A-Za-z0-9._]{1,30}/$'
);
-- Preserve exactly the existing public catalog contract; add one public field.
create or replace function public.get_public_shop(p_slug text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',bs.id,'name',bs.name,'slug',bs.slug,'phone',bs.phone,'instagram_url',bs.instagram_url,
 'description',bs.description,'address',bs.address,'logo_url',bs.logo_url,'cover_url',bs.cover_url,'theme_color',bs.theme_color,'public_theme',bs.public_theme,
 'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'description',s.description,'price',s.price,'duration_minutes',s.duration_minutes,'photo_url',s.photo_url) order by s.name) from public.services s where s.barbershop_id=bs.id and s.active=true),'[]'::jsonb),
 'barbers',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'photo_url',b.photo_url) order by b.name) from public.barbers b where b.barbershop_id=bs.id and b.active=true),'[]'::jsonb))
 from public.barbershops bs where bs.slug=lower(trim(p_slug)) and bs.active=true limit 1;
$$;
-- Device credentials only authorize rows explicitly linked to that credential.
-- Do not look up history or loyalty using the phone number alone.
create or replace function kopcode_customer_private.account_details(p_slug text,p_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'Identificação inválida.'; end if;
 with mine as (
 select a.id,a.starts_at,a.ends_at,a.status,a.service_id,a.barber_id,s.name service,b.name barber,
 case when a.cut_subscription_id is null and a.price_at_booking is not null then greatest(0,a.price_at_booking-coalesce(a.discount_amount,0)) else null end price,
 (a.cut_subscription_id is not null) membership
 from kopcode_customer_private.booking_access k
 join public.appointments a on a.id=k.appointment_id and a.barbershop_id=k.shop_id
 join public.barbershops sh on sh.id=k.shop_id and sh.active
 left join public.services s on s.id=a.service_id and s.barbershop_id=k.shop_id
 left join public.barbers b on b.id=a.barber_id and b.barbershop_id=k.shop_id
 where sh.slug=lower(trim(p_slug)) and k.token_hash=sha256(convert_to(p_token,'UTF8'))
 ), upcoming as (select * from mine where status in ('pending','confirmed') and starts_at>=now()),
 past as (select * from mine where not(status in ('pending','confirmed') and starts_at>=now())),
 stamps as (select st.stamp,st.goal,st.prize,st.created,st.redeemed from public.ak_stamps st join mine m on m.id=st.appointment and m.status='completed' join public.barbershops sh on sh.id=st.shop and sh.slug=lower(trim(p_slug)) where sh.active),
 points as (select coalesce(sum(l.points),0) total from public.loyalty_transactions l join mine m on m.id=l.appointment_id and m.status='completed' join public.barbershops sh on sh.id=l.barbershop_id and sh.slug=lower(trim(p_slug)) where sh.active)
 select jsonb_build_object('total',(select count(*) from mine),'completed',(select count(*) from mine where status='completed'),
 'upcoming_count',(select count(*) from upcoming),'past_count',(select count(*) from past),
 'upcoming',coalesce((select jsonb_agg(to_jsonb(t) order by starts_at) from (select * from upcoming order by starts_at limit 25)t),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(to_jsonb(t) order by starts_at desc) from (select * from past order by starts_at desc limit 100)t),'[]'::jsonb),
 'last_completed',(select to_jsonb(t) from (select * from mine where status='completed' order by starts_at desc limit 1)t),
 'return_optout_token',(select r.optout_token from public.agenda_returns r join mine m on m.id=r.appointment join public.barbershops sh on sh.id=r.shop and sh.slug=lower(trim(p_slug)) where r.state in ('waiting','sending','accepted','uncertain','failed','unavailable') and not exists(select 1 from agenda_ai_dashboard_private.return_optouts o where o.shop=r.shop and o.phone=r.phone) order by m.starts_at desc limit 1),
 'loyalty_points',(select total from points),'last_stamp',(select to_jsonb(t) from (select * from stamps order by created desc limit 1)t),
 'prizes',coalesce((select jsonb_agg(to_jsonb(t) order by created desc) from (select prize,created,redeemed from stamps where stamp>=goal order by created desc limit 25)t),'[]'::jsonb)) into result;
 return result;
end $$;
revoke all on function kopcode_customer_private.account_details(text,text) from public,anon,authenticated;
grant execute on function kopcode_customer_private.account_details(text,text) to anon,authenticated;
grant usage on schema kopcode_customer_private to anon,authenticated;
create or replace function public.customer_account_details(p_slug text,p_token text)
returns jsonb language sql stable security invoker set search_path='' as $$select kopcode_customer_private.account_details(p_slug,p_token)$$;
revoke all on function public.customer_account_details(text,text) from public,anon,authenticated;
grant execute on function public.customer_account_details(text,text) to anon,authenticated;
