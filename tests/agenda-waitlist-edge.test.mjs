import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import vm from 'node:vm'
const src=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/agenda-waitlist/index.ts',import.meta.url),'utf8').replace(/^import .*\n/m,''))
const job={id:'offer',slug:'teste',instance_name:'ak-12345678901234567890',phone:'54999999999',shop_name:'Barbearia teste',barber_name:'Profissional teste',service_name:'Corte',starts_at:'2026-12-28T18:00:00Z',service:'service',barber:'barber'}
function mock({authorized=true,connected=true,available=true,send='accepted'}={}){
 let handler,claimCount=0
 const outcomes=[],sent=[]
 const createClient=()=>({rpc:async(name,args)=>{
  if(name==='agenda_reminder_is_authorized')return {data:authorized}
  if(name==='agenda_waitlist_claim')return {data:claimCount++===0?job:null}
  if(name==='agenda_waitlist_validate')return {data:available}
  if(name==='agenda_waitlist_outcome'){outcomes.push(args.p_state);return {data:true}}
  throw Error(name)
 }})
 vm.runInNewContext(src,{Deno:{serve(fn){handler=fn},env:{get(k){return k==='EVOLUTION_API_URL'?'https://example.test':'configured'}}},createClient,Response,Request,URLSearchParams,AbortSignal,Intl,Date,console,fetch:async(url,opts)=>{
  if(url.includes('connectionState'))return Response.json({instance:{state:connected?'open':'close'}})
  sent.push(JSON.parse(opts.body))
  if(send==='uncertain')throw Error('timeout')
  if(send==='failed')return new Response('error',{status:400})
  return Response.json({key:{id:'accepted-message'}})
 }})
 const call=(body={},token='a'.repeat(32))=>handler(new Request('https://example.test',{method:'POST',headers:{'Content-Type':'application/json','x-agenda-cron-token':token},body:JSON.stringify(body)}))
 return {call,outcomes,sent,claims:()=>claimCount}
}
test('unauthorized and dry-run requests never claim or send',async()=>{
 const no=mock({authorized:false});assert.equal((await no.call()).status,403);assert.equal(no.claims(),0)
 const dry=mock();assert.equal((await dry.call({dry_run:true})).status,200);assert.equal(dry.claims(),0);assert.equal(dry.sent.length,0)
})
test('connection and availability verified before sending',async()=>{
 const offline=mock({connected:false});await offline.call();assert.deepEqual(offline.outcomes,['offline']);assert.equal(offline.sent.length,0)
 const occupied=mock({available:false});await occupied.call();assert.deepEqual(occupied.outcomes,['unavailable']);assert.equal(occupied.sent.length,0)
})
test('accepted offer includes localized slot and deep link without secrets or phone',async()=>{
 const x=mock();await x.call();assert.deepEqual(x.outcomes,['accepted']);assert.equal(x.sent.length,1);assert.equal(x.sent[0].number,'5554999999999')
 assert.match(x.sent[0].text,/date=2026-12-28&time=15%3A00/);assert.match(x.sent[0].text,/10 minutos/);assert.match(x.sent[0].text,/não está bloqueada/);assert.ok(!x.sent[0].text.includes(job.phone))
})
test('uncertain send is reported without retrying the same customer',async()=>{
 const x=mock({send:'uncertain'});await x.call();assert.deepEqual(x.outcomes,['uncertain']);assert.equal(x.sent.length,1)
 const y=mock({send:'failed'});await y.call();assert.deepEqual(y.outcomes,['failed']);assert.equal(y.sent.length,1)
})
