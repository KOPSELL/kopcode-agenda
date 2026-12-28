-- Optional attribution, always within the same shop.
alter table public.shop_expenses
 add column barber_id uuid,
 add column service_id uuid,
 add column product_id uuid,
 add constraint expense_one_item check(num_nonnulls(service_id,product_id)<=1),
 add foreign key(barber_id,barbershop_id) references public.barbers(id,barbershop_id),
 add foreign key(service_id,barbershop_id) references public.services(id,barbershop_id),
 add foreign key(product_id,barbershop_id) references public.products(id,barbershop_id);
alter table public.product_sales add column barber_id uuid,
 add foreign key(barber_id,barbershop_id) references public.barbers(id,barbershop_id);
create index if not exists ak_expense_month on public.shop_expenses(barbershop_id,expense_date);
create index if not exists ak_sales_month on public.product_sales(barbershop_id,created_at);
create or replace function public.ak_financial_month(p_shop uuid,p_month date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 z text;
 d date:=date_trunc('month',p_month::timestamp)::date;
 stopdate date:=(d+interval '1 month')::date;
 t0 timestamptz;
 t1 timestamptz;
begin
 select coalesce(nullif(b.timezone,''),'America/Sao_Paulo') into z from public.barbershops b
 where b.id=p_shop and b.owner_id=auth.uid();
 if not found or d is null then raise exception 'Acesso negado' using errcode='42501'; end if;
 t0:=d::timestamp at time zone z;
 t1:=stopdate::timestamp at time zone z;
 return jsonb_build_object(
 'services',coalesce((select jsonb_agg(to_jsonb(q)) from (
 select a.barber_id barber,a.service_id item,s.name,count(*) qty,
 count(a.cut_subscription_id) covered,
 sum(case when a.cut_subscription_id is null then greatest(0,coalesce(a.price_at_booking,s.price,0)-coalesce(a.discount_amount,0)) else 0 end) revenue,
 sum(case when a.cut_subscription_id is null then coalesce(a.discount_amount,0) else 0 end) discount,
 coalesce(b.commission_percent,0) rate
 from public.appointments a
 join public.services s on s.id=a.service_id and s.barbershop_id=p_shop
 join public.barbers b on b.id=a.barber_id and b.barbershop_id=p_shop
 where a.barbershop_id=p_shop and a.status='completed' and a.starts_at>=t0 and a.starts_at<t1
 group by a.barber_id,a.service_id,s.name,b.commission_percent order by a.barber_id,a.service_id
 ) q),'[]'::jsonb),
 'sales',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'item',p.product_id,'name',p.product_name,'barber',coalesce(a.barber_id,p.barber_id),'qty',p.quantity,'revenue',p.total,'cost',p.cost_at_sale*p.quantity,'day',(p.created_at at time zone z)::date) order by p.created_at desc)
 from public.product_sales p left join public.appointments a on a.id=p.appointment_id and a.barbershop_id=p_shop
 where p.barbershop_id=p_shop and p.created_at>=t0 and p.created_at<t1),'[]'::jsonb),
 'expenses',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'description',e.description,'category',e.category,'amount',e.amount,'expense_date',e.expense_date,'barber_id',e.barber_id,'product_id',e.product_id,'service_id',e.service_id) order by e.expense_date desc,e.created_at desc)
 from public.shop_expenses e where e.barbershop_id=p_shop and e.expense_date>=d and e.expense_date<stopdate),'[]'::jsonb),
 'plans',(select jsonb_build_object('qty',count(*),'revenue',coalesce(sum(c.price_paid),0)) from public.cut_subscriptions c
 where c.barbershop_id=p_shop and c.activated_at>=t0 and c.activated_at<t1));
end $$;
revoke all on function public.ak_financial_month(uuid,date) from public,anon;
grant execute on function public.ak_financial_month(uuid,date) to authenticated;
