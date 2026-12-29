begin;

-- Each public customer credential identifies a browser, not a verified telephone number.
-- Never make historical appointments accessible just because a phone number matches.
create table if not exists kopcode_customer_private.customer_profiles (
 id uuid primary key default gen_random_uuid(),
 shop_id uuid not null references public.barbershops(id) on delete cascade,
 token_hash bytea not null,
 full_name text not null check (length(btrim(full_name)) between 2 and 100),
 phone text not null check (phone ~ '^[1-9][0-9]{9,10}$'),
 created_at timestamptz not null default now(),
 unique(shop_id,token_hash)
);
alter table kopcode_customer_private.customer_profiles enable row level security;
revoke all on kopcode_customer_private.customer_profiles from public,anon,authenticated;
create index if not exists customer_profiles_shop_phone_idx on kopcode_customer_private.customer_profiles(shop_id,phone);

create or replace function kopcode_customer_private.normalize_staff_phone(v text)
returns text language sql immutable set search_path='' as $$
 select case when d ~ '^55[0-9]{10,11}$' then substr(d,3) else d end
 from (select regexp_replace(coalesce(v,''),'[^0-9]','','g') d)x
$$;
create or replace function kopcode_customer_private.normalize_staff_name(v text)
returns text language sql immutable set search_path='' as $$
 select translate(lower(btrim(coalesce(v,''))), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')
$$;
revoke all on function kopcode_customer_private.normalize_staff_phone(text),kopcode_customer_private.normalize_staff_name(text) from public,anon,authenticated;

-- Recover existing devices using only previously linked bookings or subscriptions.
insert into kopcode_customer_private.customer_profiles(shop_id,token_hash,full_name,phone)
select distinct on(shop_id,token_hash) shop_id,token_hash,full_name,phone
from (
 select k.shop_id,k.token_hash,btrim(a.client_name) full_name,kopcode_customer_private.normalize_staff_phone(a.client_phone) phone,a.created_at at_time
 from kopcode_customer_private.booking_access k join public.appointments a on a.id=k.appointment_id and a.barbershop_id=k.shop_id
 union all
 select s.barbershop_id,s.token_hash,btrim(s.client_name),kopcode_customer_private.normalize_staff_phone(s.client_phone),s.requested_at
 from public.cut_subscriptions s
) p where length(full_name) between 2 and 100 and phone ~ '^[1-9][0-9]{9,10}$'
order by shop_id,token_hash,at_time desc
on conflict(shop_id,token_hash) do nothing;

-- Save profiles at the point of registration, even before the first booking.
create or replace function kopcode_customer_private.register_profile(p_slug text,p_name text,p_phone text,p_token text)
returns text language plpgsql security definer set search_path='' as $$
declare v_shop uuid;v_id uuid;v_name text:=btrim(coalesce(p_name,''));v_phone text:=kopcode_customer_private.normalize_staff_phone(p_phone);v_hash bytea;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' or length(v_name) not between 2 and 100
 or v_phone !~ '^(1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])9[0-9]{8}$'
 then raise exception 'Nome, celular ou identificação do aparelho inválidos.'; end if;
 select id into v_shop from public.barbershops where slug=lower(btrim(p_slug)) and active;
 if not found then raise exception 'Barbearia indisponível.'; end if;
 v_hash:=sha256(convert_to(p_token,'UTF8'));
 insert into kopcode_customer_private.customer_profiles(shop_id,token_hash,full_name,phone)
 values(v_shop,v_hash,v_name,v_phone) on conflict(shop_id,token_hash) do nothing;
 select id into v_id from kopcode_customer_private.customer_profiles where shop_id=v_shop and token_hash=v_hash;
 return upper(left(v_id::text,8));
end;
$$;
revoke all on function kopcode_customer_private.register_profile(text,text,text,text) from public,anon,authenticated;
grant execute on function kopcode_customer_private.register_profile(text,text,text,text) to anon,authenticated;
grant usage on schema kopcode_customer_private to anon,authenticated;
create or replace function public.customer_register_profile(p_slug text,p_name text,p_phone text,p_token text)
returns text language sql security invoker set search_path='' as $$
 select kopcode_customer_private.register_profile(p_slug,p_name,p_phone,p_token)
$$;
revoke all on function public.customer_register_profile(text,text,text,text) from public,anon,authenticated;
grant execute on function public.customer_register_profile(text,text,text,text) to anon,authenticated;

-- Older frontends and future public bookings also populate the directory.
create or replace function kopcode_customer_private.profile_from_booking()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into kopcode_customer_private.customer_profiles(shop_id,token_hash,full_name,phone)
 select new.shop_id,new.token_hash,btrim(a.client_name),kopcode_customer_private.normalize_staff_phone(a.client_phone)
 from public.appointments a where a.id=new.appointment_id and a.barbershop_id=new.shop_id
 and length(btrim(a.client_name)) between 2 and 100
 and kopcode_customer_private.normalize_staff_phone(a.client_phone) ~ '^[1-9][0-9]{9,10}$'
 on conflict(shop_id,token_hash) do nothing;
 return new;
end;
$$;
revoke all on function kopcode_customer_private.profile_from_booking() from public,anon,authenticated;
create trigger customer_profile_from_booking after insert on kopcode_customer_private.booking_access for each row execute function kopcode_customer_private.profile_from_booking();

-- Search is performed on the server for BOTH the shop owner and its active barbers.
-- Profiles take precedence over a CRM row with the same name/phone, but two
-- device credentials are never merged. The visible code distinguishes them.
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
    and kopcode_customer_private.normalize_staff_name(p.full_name)=kopcode_customer_private.normalize_staff_name(c.full_name))
 ), candidates as (select * from profiles union all select * from crm)
 select c.id,c.full_name,c.phone,c.has_account,c.account_code from candidates c
 where strpos(kopcode_customer_private.normalize_staff_name(c.full_name),q)>0
 or (length(qphone)>=2 and p_query !~ '[[:alpha:]]' and strpos(c.phone,qphone)>0)
 or (c.has_account and lower(c.account_code)=q)
 order by c.has_account desc,(strpos(kopcode_customer_private.normalize_staff_name(c.full_name),q)=1) desc,c.full_name,c.id
 limit 30;
end;
$$;
revoke all on function kopcode_customer_private.staff_search(uuid,text) from public,anon,authenticated;
grant execute on function kopcode_customer_private.staff_search(uuid,text) to authenticated;
create or replace function public.staff_search_booking_customers(p_shop uuid,p_query text)
returns table(id uuid,full_name text,phone text,has_account boolean,account_code text)
language sql stable security invoker set search_path='' as $$
 select * from kopcode_customer_private.staff_search(p_shop,p_query)
$$;
revoke all on function public.staff_search_booking_customers(uuid,text) from public,anon,authenticated;
grant execute on function public.staff_search_booking_customers(uuid,text) to authenticated;

-- Create/update and link in one transaction. Existing manual booking functions
-- retain all their checks (ownership, service, hours, overlaps). The explicit
-- profile ID, not a name/phone match, authorizes a NEW linked booking.
create or replace function kopcode_customer_private.staff_book(
 p_shop uuid,p_profile uuid,p_barber uuid,p_service uuid,p_starts_at timestamptz,p_notes text,p_appointment_id uuid,p_status text,p_as_owner boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare p kopcode_customer_private.customer_profiles%rowtype;r jsonb;v_id uuid;
begin
 if auth.uid() is null or not exists (
  select 1 from public.barbershops sh join public.barbers b on b.barbershop_id=sh.id
  where sh.id=p_shop and sh.active and b.id=p_barber and b.active and
   ((p_as_owner is true and sh.owner_id=auth.uid()) or (p_as_owner is false and b.user_id=auth.uid()))
 ) then raise exception 'Sem permissão para agendar neste profissional.' using errcode='42501'; end if;
 select * into p from kopcode_customer_private.customer_profiles where id=p_profile and shop_id=p_shop;
 if not found then raise exception 'Conta não encontrada nesta barbearia.' using errcode='42501'; end if;
 if p_as_owner then
  if p_appointment_id is not null then raise exception 'Operação não permitida.'; end if;
  r:=public.owner_create_appointment(p_barber,p_service,p_starts_at,p.full_name,p.phone,p_notes);
 else
  if p_appointment_id is not null and exists (
   select 1 from kopcode_customer_private.booking_access a where a.appointment_id=p_appointment_id and (a.shop_id<>p_shop or a.token_hash<>p.token_hash)
  ) then raise exception 'Este agendamento já está vinculado a outra conta. Não é possível trocar sua titularidade.'; end if;
  r:=public.barber_save_appointment(p_service,p_starts_at,p.full_name,p.phone,p_notes,p_appointment_id,p_status);
 end if;
 v_id:=(r->>'id')::uuid;
 if not exists(select 1 from public.appointments a where a.id=v_id and a.barbershop_id=p_shop and a.barber_id=p_barber) then raise exception 'Agendamento fora da agenda selecionada.'; end if;
 insert into kopcode_customer_private.booking_access(appointment_id,shop_id,token_hash)
 values(v_id,p_shop,p.token_hash) on conflict(appointment_id) do nothing;
 if not exists(select 1 from kopcode_customer_private.booking_access a where a.appointment_id=v_id and a.shop_id=p_shop and a.token_hash=p.token_hash)
 then raise exception 'Não foi possível vincular a conta.'; end if;
 return r;
end;
$$;
revoke all on function kopcode_customer_private.staff_book(uuid,uuid,uuid,uuid,timestamptz,text,uuid,text,boolean) from public,anon,authenticated;
grant execute on function kopcode_customer_private.staff_book(uuid,uuid,uuid,uuid,timestamptz,text,uuid,text,boolean) to authenticated;
create or replace function public.staff_book_for_customer(p_shop uuid,p_profile uuid,p_barber uuid,p_service uuid,p_starts_at timestamptz,p_notes text,p_appointment_id uuid,p_status text,p_as_owner boolean)
returns jsonb language sql security invoker set search_path='' as $$
 select kopcode_customer_private.staff_book(p_shop,p_profile,p_barber,p_service,p_starts_at,p_notes,p_appointment_id,p_status,p_as_owner)
$$;
revoke all on function public.staff_book_for_customer(uuid,uuid,uuid,uuid,timestamptz,text,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.staff_book_for_customer(uuid,uuid,uuid,uuid,timestamptz,text,uuid,text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
