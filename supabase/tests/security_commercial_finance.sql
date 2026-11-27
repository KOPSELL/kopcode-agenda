-- Run ONLY against a disposable local/staging database after applying migrations.
-- Catalog assertions do not touch customer records; abort on any unsafe privilege.
begin transaction read only;
do $$
begin
  if has_table_privilege('authenticated','public.shop_subscriptions','INSERT')
     or has_table_privilege('authenticated','public.shop_subscriptions','UPDATE')
     or has_table_privilege('authenticated','public.shop_subscriptions','DELETE')
     or has_any_column_privilege('authenticated','public.shop_subscriptions','UPDATE')
     or has_any_column_privilege('authenticated','public.shop_subscriptions','INSERT')
     or has_table_privilege('anon','public.shop_subscriptions','SELECT') then
    raise exception 'Subscription write/read isolation failed';
  end if;
  if not has_column_privilege('authenticated','public.appointments','status','UPDATE')
     or has_column_privilege('authenticated','public.appointments','price_at_booking','UPDATE')
     or has_column_privilege('authenticated','public.appointments','discount_amount','UPDATE')
     or has_column_privilege('authenticated','public.appointments','payment_method','UPDATE')
     or has_table_privilege('authenticated','public.appointments','DELETE') then
    raise exception 'Appointment financial privileges failed';
  end if;
  if has_table_privilege('authenticated','public.product_sales','UPDATE')
     or has_table_privilege('authenticated','public.product_sales','DELETE')
     or has_any_column_privilege('authenticated','public.product_sales','UPDATE') then
    raise exception 'Sales immutability privileges failed';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid='public.appointments'::regclass
    and tgname='appointments_guard_finance' and tgenabled in ('O','A')) then
    raise exception 'Financial guard trigger missing';
  end if;
end $$;
rollback;
