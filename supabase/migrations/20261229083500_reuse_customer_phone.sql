begin;

-- A phone with or without +55 must identify the same CRM row in a shop.
-- Keep existing CRM IDs, phone representations, points, records and notes.
-- Index creation intentionally fails rather than merging conflicting records.
create unique index if not exists crm_customers_shop_normalized_phone_uidx
 on public.crm_customers(barbershop_id,(kopcode_customer_private.normalize_staff_phone(phone)));

create or replace function public.sync_crm_from_appointment()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_customer_id uuid;
  v_phone text := kopcode_customer_private.normalize_staff_phone(new.client_phone);
  v_stored_phone text;
  v_service_name text;
  v_was_no_show boolean := false;
begin
  if tg_op = 'UPDATE' then
    v_was_no_show := old.status = 'no_show';
  end if;

  if v_phone = '' then
    return new;
  end if;

  select name into v_service_name from public.services
  where id = new.service_id and barbershop_id = new.barbershop_id;

  insert into public.crm_customers (barbershop_id, full_name, phone, preferred_services)
  values (new.barbershop_id, new.client_name, v_phone,
          case when v_service_name is null then '{}' else array[v_service_name] end)
  on conflict (barbershop_id, (kopcode_customer_private.normalize_staff_phone(phone))) do update
    set full_name = public.crm_customers.full_name,
        preferred_services = case
          when v_service_name is null or v_service_name = any(public.crm_customers.preferred_services)
          then public.crm_customers.preferred_services
          else array_append(public.crm_customers.preferred_services, v_service_name)
        end,
        updated_at = now()
  returning id, phone into v_customer_id, v_stored_phone;

  -- Keep the stored representation for existing customers: the older
  -- fidelity workflow compares appointment and CRM phone values exactly.
  -- The normalized index ensures that either representation finds the same ID.
  new.client_phone := v_stored_phone;

  if new.status = 'completed' and not coalesce(new.loyalty_points_awarded, false) then
    update public.crm_customers set
      total_visits = total_visits + 1,
      loyalty_points = loyalty_points + 1,
      last_visit_at = new.starts_at,
      updated_at = now()
    where id = v_customer_id;
    insert into public.loyalty_transactions (barbershop_id, customer_id, appointment_id, points, description)
    values (new.barbershop_id, v_customer_id, new.id, 1, 'Ponto por atendimento concluído');
    new.loyalty_points_awarded := true;
  elsif new.status = 'no_show' and not v_was_no_show then
    update public.crm_customers set no_show_count = no_show_count + 1, updated_at = now()
    where id = v_customer_id;
  end if;
  return new;
end;
$$;

-- Account results replace the redundant CRM entry regardless of spelling;
-- searching the former CRM name still finds the account(s) for this phone.
create or replace function kopcode_customer_private.staff_search(p_shop uuid,p_query text)
returns table(id uuid,full_name text,phone text,has_account boolean,account_code text)
language plpgsql stable security definer set search_path='' as $$
declare q text:=kopcode_customer_private.normalize_staff_name(left(p_query,100)); qphone text:=kopcode_customer_private.normalize_staff_phone(left(p_query,100));
begin
 if auth.uid() is null or not exists(
   select 1 from public.barbershops sh where sh.id=p_shop and sh.active and
    (sh.owner_id=auth.uid() or exists(select 1 from public.barbers b where b.barbershop_id=sh.id and b.user_id=auth.uid() and b.active))
 ) then raise exception 'Acesso negado à lista de clientes.' using errcode='42501'; end if;
 if length(q)<2 then return; end if;
 return query
 with profiles as (
   select p.id,p.full_name,p.phone,true has_account,upper(left(p.id::text,8)) account_code from kopcode_customer_private.customer_profiles p where p.shop_id=p_shop
 ), crm as (
   select c.id,c.full_name,kopcode_customer_private.normalize_staff_phone(c.phone) phone,false has_account,null::text account_code
   from public.crm_customers c where c.barbershop_id=p_shop and not exists (
    select 1 from profiles p where p.phone=kopcode_customer_private.normalize_staff_phone(c.phone)
    and p.phone<>'')
 ), candidates as (select * from profiles union all select * from crm)
 select c.id,c.full_name,c.phone,c.has_account,c.account_code from candidates c
 where strpos(kopcode_customer_private.normalize_staff_name(c.full_name),q)>0
 or (c.has_account and exists (
   select 1 from public.crm_customers alias where alias.barbershop_id=p_shop
   and kopcode_customer_private.normalize_staff_phone(alias.phone)=c.phone
   and strpos(kopcode_customer_private.normalize_staff_name(alias.full_name),q)>0))
 or (length(qphone)>=2 and p_query !~ '[[:alpha:]]' and strpos(c.phone,qphone)>0)
 or (c.has_account and lower(c.account_code)=q)
 order by (c.phone=qphone and length(qphone) in (10,11)) desc,c.has_account desc,(strpos(kopcode_customer_private.normalize_staff_name(c.full_name),q)=1) desc,c.full_name,c.id
 limit 30;
end;
$$;

notify pgrst,'reload schema';
commit;
