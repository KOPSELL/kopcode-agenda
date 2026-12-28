import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
const read=name=>fs.readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8')
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create schema kopcode_customer_private; create table kopcode_customer_private.booking_access(appointment_id uuid,shop_id uuid,token_hash bytea);
create schema agenda_ai_private;
create function agenda_ai_private.normalize_whatsapp_phone(p text) returns text language sql immutable as $$select nullif(regexp_replace(regexp_replace(p,'[^0-9]','','g'),'^55([0-9]{10,11})$','\\1'),'')$$;
create table agenda_ai_private.processed_messages(barbershop_id uuid,usage_day date,client_phone text,created_at timestamptz);
create table agenda_ai_private.appointment_action_audit(barbershop_id uuid,created_at timestamptz,action text);
create table agenda_ai_private.daily_usage(barbershop_id uuid,usage_day date,client_phone text,used_count int);
create table public.barbershops(id uuid primary key,owner_id uuid,name text,slug text,active boolean,timezone text,opening_hours jsonb);
create table public.barbers(id uuid primary key,barbershop_id uuid,name text,active boolean);
create table public.services(id uuid primary key,barbershop_id uuid,name text,active boolean,duration_minutes int);
create table public.appointments(id uuid primary key default gen_random_uuid(),barbershop_id uuid,barber_id uuid,service_id uuid,client_name text,client_phone text,starts_at timestamptz,ends_at timestamptz,status text,price_at_booking numeric,discount_amount numeric,cut_subscription_id uuid,created_at timestamptz default now());
create table public.whatsapp_connections(barbershop_id uuid,active boolean,instance_name text,created_at timestamptz default now(),updated_at timestamptz default now());
create table public.shop_subscriptions(barbershop_id uuid,status text,trial_ends_at timestamptz,current_period_end timestamptz,current_period_ends_at timestamptz);
create table public.crm_customers(barbershop_id uuid,phone text,last_visit_at timestamptz,total_visits int);
create table public.whatsapp_human_support(barbershop_id uuid,requested_at timestamptz);
create table public.agenda_returns(appointment uuid primary key references public.appointments,shop uuid references public.barbershops,phone text,state text default 'waiting',processed_at timestamptz);
alter table public.agenda_returns enable row level security;
grant select on all tables in schema public to service_role;
`)
await db.exec(read('20261227170142_agenda_waitlist_recovery.sql').split('-- Same authenticated cron convention')[0])
await db.exec(read('20261227170747_agenda_waitlist_rpc_hardening.sql'))
await db.exec(read('20261227001009_whatsapp_ai_dashboard.sql'))
await db.exec(read('20261228090000_minha_ia_kopcode.sql'))
const shop='00000000-0000-0000-0000-000000000001', owner='00000000-0000-0000-0000-000000000002', other='00000000-0000-0000-0000-000000000003', ap='00000000-0000-0000-0000-000000000004', legacy='00000000-0000-0000-0000-000000000005', token='x'.repeat(64)
const q=async(sql,params=[]) => (await db.query(sql,params)).rows[0]?.v
await db.query("insert into barbershops values($1,$2,'Teste','teste',true,'America/Sao_Paulo','{}')",[shop,owner])
await db.query("insert into shop_subscriptions values($1,'trialing',now()+interval '3 days',null,null)",[shop])
await db.query("insert into whatsapp_connections(barbershop_id,active,instance_name) values($1,true,$2)",[shop,'ak-'+shop.replaceAll('-','').slice(0,20)])
await db.query("insert into appointments(id,barbershop_id,client_name,client_phone,starts_at,ends_at,status) values($1,$2,'Pessoa','54999999991',now()-interval '15 days 1 hour',now()-interval '15 days','completed'),($3,$2,'Legado','54999999992',now()-interval '15 days 1 hour',now()-interval '15 days','completed')",[ap,shop,legacy])
await db.query("insert into kopcode_customer_private.booking_access values($1,$2,sha256(convert_to($3,'UTF8')))",[ap,shop,token])
assert.equal(await q('select agenda_return_request_v2($1,$2) v',[ap,'wrong']),null)
const opt=await q('select agenda_return_request_v2($1,$2) v',[ap,token]);assert.ok(opt)
assert.equal(await q('select agenda_return_request_v2($1,$2) v',[ap,token]),null)
await db.query("insert into agenda_returns(appointment,shop,phone) values($1,$2,'54999999992')",[legacy,shop])
assert.equal(await q('select count(*)::int v from agenda_due_returns'),1)
await db.query("select set_config('test.uid',$1,false)",[owner])
let dash=await q('select minha_ia_kopcode($1,7) v',[shop])
assert.equal(dash.return_suggestion_count,1);assert.equal(dash.plan_valid,true);assert.equal(dash.free_today,0)
await db.query("select set_config('test.uid',$1,false)",[other])
assert.equal(await q('select minha_ia_kopcode($1,7) v',[shop]),null)
assert.equal(await q("select has_function_privilege('anon','public.minha_ia_kopcode(uuid,integer)','EXECUTE') v"),false)
assert.equal(await q("select has_table_privilege('anon','public.agenda_returns','SELECT') v"),false)
assert.equal(await q('select agenda_return_optout($1) v',[opt]),true)
assert.equal(await q('select count(*)::int v from agenda_due_returns'),0)
assert.equal(await q('select agenda_return_request_v2($1,$2) v',[ap,token]),null)
await db.exec("update shop_subscriptions set trial_ends_at=now()-interval '1 second'")
assert.equal(await q('select agenda_ai_dashboard_private.plan_valid($1) v',[shop]),false)
console.log('Minha IA: valid consent, 15-day eligibility, legacy 30-day consent, deduplication, opt-out, plan expiry, dashboard tenant isolation passed.')
await db.close()
