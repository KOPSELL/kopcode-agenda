import {PGlite} from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const db=new PGlite()
await db.exec(`
create role anon;create role authenticated;create schema kopcode_customer_private;create schema agenda_ai_dashboard_private;
create table barbershops(id uuid primary key,slug text,name text,phone text,description text,address text,logo_url text,cover_url text,theme_color text,public_theme text,active boolean);
create table services(id uuid primary key,barbershop_id uuid,name text,description text,price numeric,duration_minutes int,photo_url text,active boolean);
create table barbers(id uuid primary key,barbershop_id uuid,name text,photo_url text,active boolean);
create table appointments(id uuid primary key,barbershop_id uuid,service_id uuid,barber_id uuid,starts_at timestamptz,ends_at timestamptz,status text,cut_subscription_id uuid,price_at_booking numeric,discount_amount numeric);
create table kopcode_customer_private.booking_access(appointment_id uuid,shop_id uuid,token_hash bytea);
create table ak_stamps(appointment uuid,shop uuid,stamp int,goal int,prize text,created timestamptz,redeemed timestamptz);
create table loyalty_transactions(appointment_id uuid,barbershop_id uuid,points int);
create table agenda_returns(appointment uuid,shop uuid,phone text,optout_token uuid,state text);
create table agenda_ai_dashboard_private.return_optouts(shop uuid,phone text);
`)
await db.exec(readFileSync(new URL('../supabase/migrations/20261228100000_customer_area_social.sql',import.meta.url),'utf8'))
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0')
const token='a'.repeat(64),other='b'.repeat(64)
const q=async(sql,params=[]) => (await db.query(sql,params)).rows[0]?.v
await db.query("insert into barbershops(id,slug,name,active,instagram_url) values($1,'test','Test',true,'https://www.instagram.com/teste.barber/'),($2,'another','Other',true,null)",[id(1),id(2)])
assert.equal((await q("select get_public_shop('test') v")).instagram_url,'https://www.instagram.com/teste.barber/')
await assert.rejects(db.query("update barbershops set instagram_url='javascript:alert(1)' where id=$1",[id(1)]))
await db.query("insert into appointments values($1,$2,null,null,now()+interval '1 day',now()+interval '1 day 30 minutes','confirmed',null,50,5),($3,$2,null,null,now()-interval '1 day',now()-interval '23 hours','completed',null,40,5),($4,$5,null,null,now()-interval '2 days',now()-interval '47 hours','completed',null,90,0),($6,$2,null,null,now()-interval '3 days',now()-interval '71 hours','completed',null,90,0)",[id(3),id(1),id(4),id(5),id(2),id(6)])
await db.query("insert into kopcode_customer_private.booking_access values($1,$2,sha256(convert_to($3,'UTF8'))),($4,$2,sha256(convert_to($3,'UTF8'))),($5,$6,sha256(convert_to($3,'UTF8'))),($7,$2,sha256(convert_to($8,'UTF8')))",[id(3),id(1),token,id(4),id(5),id(2),id(6),other])
await db.query("insert into loyalty_transactions values($1,$2,10),($3,$2,99),($4,$5,99)",[id(4),id(1),id(6),id(5),id(2)])
await db.query("insert into ak_stamps values($1,$2,2,10,'Pomada',now(),null),($3,$2,9,10,'Outra',now(),null)",[id(4),id(1),id(6)])
await db.query("insert into agenda_returns values($1,$2,'54999999999',$3,'waiting'),($4,$2,'54999999998',$5,'waiting')",[id(4),id(1),id(8),id(6),id(9)])
await db.exec('set role anon')
const a=await q("select customer_account_details('test',$1) v",[token])
assert.equal(a.total,2);assert.equal(a.upcoming_count,1);assert.equal(a.completed,1);assert.equal(a.upcoming[0].price,45);assert.equal(a.last_completed.price,35);assert.equal(a.loyalty_points,10);assert.equal(a.last_stamp.stamp,2);assert.equal(a.return_optout_token,id(8))
const b=await q("select customer_account_details('test',$1) v",['c'.repeat(64)])
assert.equal(b.total,0);assert.equal(b.return_optout_token,null);assert.equal(b.loyalty_points,0)
assert.equal((await q("select customer_account_details('another',$1) v",[token])).total,1)
assert.equal(await q("select has_table_privilege('anon','kopcode_customer_private.booking_access','select') v"),false)
await assert.rejects(db.query("select customer_account_details('test','short')"))
await db.close()
console.log('Customer area: private token, shop isolation, upcoming vs history, service value, loyalty, opt-out token, social profile validation passed.')
