import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create table public.barbershops(id uuid primary key,owner_id uuid,name text,slug text,active boolean,timezone text,opening_hours jsonb);
create table public.barbers(id uuid primary key,barbershop_id uuid,name text,active boolean);
create table public.services(id uuid primary key,barbershop_id uuid,name text,active boolean,duration_minutes int);
create table public.appointments(id uuid primary key default gen_random_uuid(),barbershop_id uuid,barber_id uuid,service_id uuid,client_phone text,starts_at timestamptz,ends_at timestamptz,status text,price_at_booking numeric,discount_amount numeric,cut_subscription_id uuid);
create table public.whatsapp_connections(barbershop_id uuid,active boolean,instance_name text);
`)
const sql=fs.readFileSync(process.argv[2]||new URL('../supabase/migrations/20261227170142_agenda_waitlist_recovery.sql',import.meta.url),'utf8').split('-- Same authenticated cron convention')[0]
await db.exec(sql)
await db.exec(fs.readFileSync(process.argv[3]||new URL('../supabase/migrations/20261227170747_agenda_waitlist_rpc_hardening.sql',import.meta.url),'utf8'))
const ids={shop:'00000000-0000-0000-0000-000000000001',shop2:'00000000-0000-0000-0000-000000000002',owner:'00000000-0000-0000-0000-000000000003',barber:'00000000-0000-0000-0000-000000000004',service:'00000000-0000-0000-0000-000000000005',cancel:'00000000-0000-0000-0000-000000000006',book:'00000000-0000-0000-0000-000000000007',owner2:'00000000-0000-0000-0000-000000000008'}
const {shop,shop2,owner,barber,service,cancel,book,owner2}=ids
const day=(await db.query("select ((now() at time zone 'America/Sao_Paulo')::date+1)::text as day")).rows[0].day
const time=day+'T15:00:00-03:00',end=day+'T15:30:00-03:00'
const hours=Object.fromEntries(Array.from({length:7},(_,i)=>[String(i),{enabled:true,start:'08:00',end:'21:00',breakEnabled:true,breakStart:'12:00',breakEnd:'13:30'}]))
const q=async(sql,params=[])=> (await db.query(sql,params)).rows[0]?.v
await db.query('insert into barbershops values($1,$2,$3,$4,true,$5,$6),($7,$8,$9,$10,true,$5,$6)',[shop,owner,'Teste','teste','America/Sao_Paulo',JSON.stringify(hours),shop2,owner2,'Outra','outra'])
await db.query("insert into barbers values($1,$2,'Barbeiro',true)",[barber,shop])
await db.query("insert into services values($1,$2,'Corte',true,30)",[service,shop])
await db.query("insert into whatsapp_connections values($1,true,$2)",[shop,'ak-'+shop.replaceAll('-','').slice(0,20)])
const status=token=>q('select agenda_waitlist_status($1,$2,$3) v',['teste',day,token])
const join=(phone,token,consent=true,period='any',b=barber)=>q('select agenda_waitlist_join($1,$2,$3,$4,$5,$6,$7,$8,$9) v',['teste',b,service,day,period,'Cliente fictício',phone,token,consent])
const token1='a'.repeat(64),token2='b'.repeat(64),token3='c'.repeat(64),token4='d'.repeat(64)
await db.query("select set_config('test.uid',$1,false)",[owner])
assert.equal((await status(token1)).enabled,false)
assert.equal(await join('54999999991',token1),false)
assert.equal(await q('select agenda_waitlist_enable($1,true) v',[shop2]),false)
assert.equal(await q('select agenda_waitlist_enable($1,true) v',[shop]),true)
assert.equal(await join('54999999991',token1,false),false)
assert.equal(await join('54999999991',token1,true,'morning'),true)
assert.equal(await join('54999999992',token2,true,'afternoon'),true)
assert.equal(await join('54999999993',token3,true,'any'),true)
assert.equal(await join('54999999992',token4),false)
assert.equal((await status(token4)).entry,null)
assert.equal(await join('54999999994',token4,true,'any',shop2),false)
assert.equal(await q('select agenda_waitlist_claim() v'),null)
await db.query("insert into appointments(id,barbershop_id,barber_id,service_id,client_phone,starts_at,ends_at,status) values($1,$2,$3,$4,'54999999999',$5,$6,'confirmed')",[cancel,shop,barber,service,time,end])
await db.query("update appointments set status='cancelled' where id=$1",[cancel])
let job=await q('select agenda_waitlist_claim() v')
assert.equal(job.phone,'54999999992')
assert.equal(await q('select agenda_waitlist_validate($1) v',[job.id]),true)
assert.equal(await q('select agenda_waitlist_outcome($1,$2) v',[job.id,'accepted']),true)
assert.equal(await q('select agenda_waitlist_claim() v'),null)
assert.equal((await status(token2)).entry.state,'offered')
await db.query("update agenda_waitlist_private.offers set expires_at=now()-interval '1 second' where id=$1",[job.id])
job=await q('select agenda_waitlist_claim() v')
assert.equal(job.phone,'54999999993')
assert.equal(await q('select agenda_waitlist_outcome($1,$2) v',[job.id,'accepted']),true)
await db.query("insert into appointments(id,barbershop_id,barber_id,service_id,client_phone,starts_at,ends_at,status,price_at_booking,discount_amount) values($1,$2,$3,$4,'54999999993',$5,$6,'confirmed',40,5)",[book,shop,barber,service,time,end])
assert.equal((await status(token3)).entry.state,'booked')
let dashboard=await q('select agenda_waitlist_dashboard($1) v',[shop])
assert.equal(dashboard.recovered,1);assert.equal(dashboard.offered,2);assert.equal(dashboard.revenue,0)
await db.query("update appointments set status='completed' where id=$1",[book])
dashboard=await q('select agenda_waitlist_dashboard($1) v',[shop]);assert.equal(dashboard.revenue,35)
await db.query("select set_config('test.uid',$1,false)",[owner2])
assert.equal(await q('select agenda_waitlist_dashboard($1) v',[shop]),null)
assert.equal(await q('select agenda_waitlist_remove($1,$2) v',[shop,(await status(token1)).entry.id]),false)
await db.exec('set role anon')
assert.equal(await q("select has_function_privilege('anon','public.agenda_waitlist_claim()','EXECUTE') v"),false)
assert.equal(await q("select has_function_privilege('anon','agenda_waitlist_private.slot_open(uuid,uuid,timestamptz,timestamptz)','EXECUTE') v"),false)
await db.exec('reset role')
assert.equal(await q("select has_table_privilege('anon','agenda_waitlist_private.requests','SELECT') v"),false)
assert.equal(await q("select has_function_privilege('anon','public.agenda_waitlist_dashboard(uuid)','EXECUTE') v"),false)
assert.equal(await q("select has_function_privilege('anon','public.agenda_waitlist_join(text,uuid,uuid,date,text,text,text,text,boolean)','EXECUTE') v"),true)
console.log('Waitlist integration: opt-in, shop isolation, period filtering, FIFO, expiry, no duplicates, recovery attribution and net revenue passed.')
await db.close()
