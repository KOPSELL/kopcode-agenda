import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create schema agenda_ai_dashboard_private; create schema kopcode_customer_private;
create table public.barbershops(id uuid primary key,owner_id uuid,name text,slug text,active boolean);
create table public.appointments(id uuid primary key default gen_random_uuid(),barbershop_id uuid,client_phone text,client_name text,created_at timestamptz default now(),starts_at timestamptz,ends_at timestamptz,status text);
create table kopcode_customer_private.booking_access(appointment_id uuid,shop_id uuid,token_hash bytea);
create table public.whatsapp_connections(barbershop_id uuid,active boolean,instance_name text);
grant select on public.appointments,public.barbershops,public.whatsapp_connections to service_role;
`)
const original=fs.readFileSync(new URL('../supabase/migrations/20261218170000_agenda_returns.sql',import.meta.url),'utf8')
await db.exec(original.split('create function public.agenda_brief')[0])
await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261227172904_agenda_return_15_days.sql',import.meta.url),'utf8'))
const q=async(sql,params=[]) => (await db.query(sql,params)).rows[0]?.v
const shop=await q("insert into barbershops values(gen_random_uuid(),gen_random_uuid(),'Teste','teste',true) returning id v")
const shop2=await q("insert into barbershops values(gen_random_uuid(),gen_random_uuid(),'Outra','outra',true) returning id v")
for(const s of [shop,shop2]) await db.query('insert into whatsapp_connections values($1,true,$2)',[s,'ak-'+s.replaceAll('-','').slice(0,20)])
const token='a'.repeat(64),wrong='b'.repeat(64)
const appointment=async(phone,days,s=shop,status='completed')=>{
 const a=await q("insert into appointments(barbershop_id,client_phone,client_name,starts_at,ends_at,status) values($1,$2,'Teste',now()-make_interval(days=>$3)-interval '30 minutes',now()-make_interval(days=>$3),$4) returning id v",[s,phone,days,status])
 await db.query("insert into kopcode_customer_private.booking_access values($1,$2,sha256(convert_to($3,'UTF8')))",[a,s,token]);return a
}
const register=(a,t=token,stop=false)=>q('select agenda_return_register($1,$2,$3) v',[a,t,stop])
const due=()=>q('select coalesce(jsonb_agg(appointment order by appointment),\'[]\') v from agenda_due_returns')
const a=await appointment('54999999991',15), b=await appointment('54999999992',14), c=await appointment('54999999993',16), d=await appointment('54999999994',15), old=await appointment('54999999995',15)
await db.query("insert into agenda_returns(appointment,shop,phone) values($1,$2,'54999999995')",[old,shop])
await db.exec('set role anon')
assert.equal(await register(a,wrong),false)
assert.equal(await register(a),true)
assert.equal(await register(a),true)
assert.equal(await q("select has_table_privilege('anon','public.agenda_returns','SELECT') v"),false)
assert.equal(await q("select has_table_privilege('anon','agenda_return_private.suppressed','SELECT') v"),false)
await db.exec('reset role')
for(const x of [b,c,d]) assert.equal(await register(x),true)
await appointment('54999999993',-1,shop,'confirmed')
const other=await appointment('54999999994',15,shop2);await register(other)
await db.exec('set role service_role')
assert.equal((await due()).includes(a),true)
assert.equal((await due()).includes(b),false)
assert.equal((await due()).includes(c),false)
assert.equal((await due()).includes(old),false)
assert.equal((await due()).includes(d),true)
const code=await q('select stop_code v from agenda_returns where appointment=$1',[d])
await db.exec('reset role; set role anon')
assert.equal(await q('select agenda_return_stop($1) v',[code]),true)
assert.equal(await q('select agenda_return_stop($1) v',[code]),true)
await db.exec('reset role')
assert.equal((await due()).includes(d),false)
assert.equal((await due()).includes(other),true)
const opted=await appointment('54999999994',15,shop)
await register(opted)
assert.equal(await q('select count(*)::int v from agenda_returns where appointment=$1',[opted]),0)
const declined=await appointment('54999999996',15)
await register(declined,token,true)
assert.equal((await due()).includes(declined),false)
assert.equal(await q('select count(*)::int v from agenda_returns where appointment=$1',[a]),1)
console.log('Returns: 15 days, legacy 30 days, no duplicate, secret token, upcoming booking exclusion, opt-out persistence and tenant isolation passed.')
await db.close()
