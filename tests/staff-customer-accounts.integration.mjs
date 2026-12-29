import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
const db=new PGlite()
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0')
const token='a'.repeat(64), other='b'.repeat(64), fresh='c'.repeat(64)
const query=async(sql,params=[]) => (await db.query(sql,params)).rows
const scalar=async(sql,params=[]) => (await query(sql,params))[0].v
await db.exec(`
 create role anon;create role authenticated;
 create schema auth; create schema kopcode_customer_private; create schema agenda_ai_dashboard_private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated,anon;
 create table barbershops(id uuid primary key,slug text,name text,owner_id uuid,phone text,description text,address text,logo_url text,cover_url text,theme_color text,public_theme text,active boolean);
 create table services(id uuid primary key,barbershop_id uuid,name text,description text,price numeric,duration_minutes int,photo_url text,active boolean);
 create table barbers(id uuid primary key,barbershop_id uuid,user_id uuid,name text,photo_url text,active boolean);
 create table appointments(id uuid primary key default gen_random_uuid(),barbershop_id uuid,service_id uuid,barber_id uuid,client_name text,client_phone text,starts_at timestamptz,ends_at timestamptz,status text,cut_subscription_id uuid,price_at_booking numeric,discount_amount numeric,loyalty_points_awarded boolean default false,created_at timestamptz default now());
 create table crm_customers(id uuid primary key default gen_random_uuid(),barbershop_id uuid,full_name text,phone text,preferred_services text[] default '{}',total_visits int default 0,no_show_count int default 0,loyalty_points int default 0,last_visit_at timestamptz,updated_at timestamptz default now(),notes text default '',unique(barbershop_id,phone));
 create table cut_subscriptions(id uuid primary key,barbershop_id uuid,client_name text,client_phone text,token_hash bytea,requested_at timestamptz);
 create table kopcode_customer_private.booking_access(appointment_id uuid primary key,shop_id uuid,token_hash bytea);
 create table ak_stamps(appointment uuid,shop uuid,stamp int,goal int,prize text,created timestamptz,redeemed timestamptz);
 create table loyalty_transactions(appointment_id uuid,barbershop_id uuid,points int,customer_id uuid,description text);
 create table agenda_returns(appointment uuid,shop uuid,phone text,optout_token uuid,state text);
 create table agenda_ai_dashboard_private.return_optouts(shop uuid,phone text);
 -- Stubs for the already deployed booking RPCs: enforce authority and insert data.
 create function owner_create_appointment(b uuid,s uuid,t timestamptz,n text,p text,note text) returns jsonb language plpgsql security definer set search_path=public as $$
 declare aid uuid;
 begin
 insert into appointments(barbershop_id,barber_id,service_id,client_name,client_phone,starts_at,ends_at,status)
 select x.barbershop_id,b,s,n,p,t,t+interval '30 min','confirmed' from barbers x join barbershops sh on sh.id=x.barbershop_id where x.id=b and sh.owner_id=auth.uid() returning id into aid;
 if aid is null then raise exception 'denied';end if;
 return jsonb_build_object('id',aid);
 end$$;
 create function barber_save_appointment(s uuid,t timestamptz,n text,p text,note text,a uuid,st text) returns jsonb language plpgsql security definer set search_path=public as $$
 declare aid uuid;
 begin
 if a is null then
 insert into appointments(barbershop_id,barber_id,service_id,client_name,client_phone,starts_at,ends_at,status)
 select x.barbershop_id,x.id,s,n,p,t,t+interval '30 min',st from barbers x where x.user_id=auth.uid() and x.active returning id into aid;
 else
 update appointments set client_name=n,client_phone=p,starts_at=t,ends_at=t+interval '30 min',status=st where id=a and barber_id in(select id from barbers where user_id=auth.uid() and active) returning id into aid;
 end if;
 if aid is null then raise exception 'denied';end if;
 return jsonb_build_object('id',aid);
 end$$;
`)
await db.query("insert into barbershops(id,slug,name,owner_id,active) values($1,'shop','Shop',$2,true),($3,'other','Other',$4,true)",[id(1),id(2),id(3),id(4)])
await db.query("insert into barbers(id,barbershop_id,user_id,name,active) values($1,$2,$3,'Barber',true),($4,$5,$6,'Other',true),($7,$2,$8,'Inactive',false)",[id(5),id(1),id(6),id(7),id(3),id(8),id(9),id(10)])
await db.query("insert into appointments(id,barbershop_id,barber_id,client_name,client_phone,starts_at,ends_at,status) values($1,$2,$3,'João Teste','5554999999999',now()+interval '1 day',now()+interval '1 day 30 minutes','confirmed')",[id(11),id(1),id(5)])
await db.query("insert into kopcode_customer_private.booking_access values($1,$2,sha256(convert_to($3,'UTF8')))",[id(11),id(1),token])
await db.query("insert into crm_customers(id,barbershop_id,full_name,phone) values($1,$2,'Nome Antigo','5554999999999'),($3,$2,'Cliente Manual','54988888888'),($4,$5,'João Outra Loja','54999999999')",[id(12),id(1),id(13),id(14),id(3)])
await db.exec(readFileSync(new URL('../supabase/migrations/20261228100000_customer_area_social.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('../supabase/migrations/20261229081000_staff_customer_accounts.sql',import.meta.url),'utf8'))
await db.exec(readFileSync(new URL('../supabase/migrations/20261229083500_reuse_customer_phone.sql',import.meta.url),'utf8'))
await db.exec("create trigger appointments_sync_crm before insert or update of status,client_name,client_phone,service_id on public.appointments for each row execute function public.sync_crm_from_appointment()")
await db.query("update crm_customers set noteS='Preservar notas',loyalty_points=7,total_visits=3 where id=$1",[id(12)])
const role=async(r,u='')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[u]);await db.exec('set role '+r)}
const search=(q,shop=id(1))=>query('select * from staff_search_booking_customers($1,$2)',[shop,q])
await role('anon')
assert.equal(await scalar("select has_table_privilege('anon','kopcode_customer_private.customer_profiles','select') v"),false)
await assert.rejects(search('joao'))
const existingCode=await scalar("select customer_register_profile('shop','João Teste','54999999999',$1) v",[token])
const newCode=await scalar("select customer_register_profile('shop','Maria Nova','54977777777',$1) v",[fresh])
await scalar("select customer_register_profile('shop','João Teste','54999999999',$1) v",[other])
assert.equal((await scalar("select customer_account_details('shop',$1) v",[other])).total,0)
await role('authenticated',id(6))
const matches=await search('JOAO')
assert.equal(matches.length,2);assert.ok(matches.every(x=>x.has_account))
const correct=matches.find(x=>x.account_code===existingCode)
assert.ok(correct);assert.equal(correct.phone,'54999999999')
assert.equal((await search('55 (54) 99999-9999')).length,2)
assert.equal((await search('Maria'))[0].account_code,newCode)
assert.equal((await search('cliente manual'))[0].has_account,false)
assert.equal((await search('Nome Antigo')).length,2) // CRM alias is searchable without another customer row
assert.ok((await search('Nome Antigo')).every(c=>c.has_account))
assert.equal((await search(existingCode)).length,1)
await assert.rejects(search('joao',id(3)))
const book=(profile,barber=id(5),shop=id(1),owner=false,appointment=null)=>scalar("select staff_book_for_customer($1,$2,$3,$4,now()+interval '2 days',null,$5,'confirmed',$6) v",[shop,profile,barber,id(15),appointment,owner])
await assert.rejects(book(correct.id,id(7),id(3)))
await assert.rejects(book(matches.find(x=>x.id!==correct.id).id,id(5),id(1),false,id(11)))
const made=await book(correct.id)
assert.ok(made.id)
const registered=(await search('Maria'))[0]
await book(registered.id)
await role('authenticated',id(2))
await book(correct.id,id(5),id(1),true)
await role('authenticated',id(10))
await assert.rejects(search('joao'))
await role('anon')
assert.equal((await scalar("select customer_account_details('shop',$1) v",[token])).total,3)
assert.equal((await scalar("select customer_account_details('shop',$1) v",[other])).total,0)
assert.equal((await scalar("select customer_account_details('shop',$1) v",[fresh])).total,1)
await assert.rejects(book(correct.id))
await db.exec('reset role')
// Both national and international representations reuse the original CRM ID
// without losing its name, notes, points or data of a different barbershop.
await db.query("insert into appointments(barbershop_id,barber_id,client_name,client_phone,starts_at,ends_at,status) values($1,$2,'Outro nome','+55 (54) 99999-9999',now(),now()+interval '30 minutes','completed')",[id(1),id(5)])
assert.equal(await scalar("select count(*) v from crm_customers where barbershop_id=$1 and kopcode_customer_private.normalize_staff_phone(phone)='54999999999'",[id(1)]),1)
const crm=(await query("select id,full_name,notes,loyalty_points,total_visits,phone from crm_customers where id=$1",[id(12)]))[0]
assert.deepEqual(crm,{id:id(12),full_name:'Nome Antigo',notes:'Preservar notas',loyalty_points:8,total_visits:4,phone:'5554999999999'})
assert.equal(await scalar("select count(*) v from crm_customers where barbershop_id=$1 and kopcode_customer_private.normalize_staff_phone(phone)='54999999999'",[id(3)]),1)
assert.equal(await scalar("select count(*) v from loyalty_transactions where customer_id=$1",[id(12)]),1)
await assert.rejects(db.query("insert into crm_customers(barbershop_id,full_name,phone) values($1,'Duplicado','54999999999')",[id(1)]))
// Direct notes updates by staff still work with the expression index.
await db.exec("grant select,update on public.crm_customers to authenticated")
await role('authenticated',id(2))
await db.query("update crm_customers set notes='Atualizado' where id=$1",[id(12)])
await db.close()
console.log('PASS: existing devices, registration before booking, accent/phone/code search, owner and barber linking, duplicate identity isolation, CRM phone deduplication, notes/loyalty preservation and cross-shop denial.')
