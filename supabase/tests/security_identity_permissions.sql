-- Read-only assertions, local/staging only. A complete base schema is required.
begin transaction read only;
do $$
declare t text;
begin
  foreach t in array array['barbershops','barbers','services','appointments','products',
    'product_sales','shop_subscriptions','crm_customers','loyalty_transactions']
  loop
    if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname='public' and c.relname=t and c.relrowsecurity) then
      raise exception 'RLS missing: %', t;
    end if;
    if has_table_privilege('anon', format('public.%I',t),'SELECT') then
      raise exception 'Anonymous direct read granted: %', t;
    end if;
  end loop;
  if to_regclass('public.shop_members') is not null then
    if has_any_column_privilege('authenticated','public.shop_members','UPDATE')
       or has_any_column_privilege('authenticated','public.shop_members','INSERT')
       or has_table_privilege('authenticated','public.shop_members','DELETE') then
      raise exception 'Membership write granted';
    end if;
  end if;
  if not exists (select 1 from pg_trigger where tgname='barbers_guard_identity'
    and tgrelid='public.barbers'::regclass and tgenabled in ('O','A')) then
    raise exception 'Barber identity guard missing';
  end if;
  if not exists (select 1 from pg_indexes where schemaname='public'
    and indexname='loyalty_one_credit_per_appointment') then
    raise exception 'Loyalty uniqueness missing';
  end if;
end $$;
rollback;
