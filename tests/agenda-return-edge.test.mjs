import { test } from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import vm from 'node:vm'
const src=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/agenda-return/index.ts',import.meta.url),'utf8').replace(/^import .*\n/m,''))
const job={appointment:'test',shop:'00000000-0000-0000-0000-000000000001',slug:'teste',name:'Teste',phone:'54999999999',instance_name:'ak-00000000000000000000',consent_days:15,optout_token:'11111111-1111-1111-1111-111111111111'}
function mock({auth=true,allowed=true,timeout=false,locked=true}={}){
 let handler;const sent=[],states=[]
 const chain=(table)=>({select(){return this},match(){return this},limit:async()=>({data:[job]}),maybeSingle:async()=>({data:table==='agenda_due_returns'?job:locked?job:null}),update(s){states.push(s.state);return this}})
 const createClient=()=>({rpc:async(name)=>({data:name==='agenda_reminder_is_authorized'?auth:allowed}),from:chain})
 vm.runInNewContext(src,{Deno:{serve(fn){handler=fn},env:{get(k){return k==='EVOLUTION_API_URL'?'https://example.test':'configured'}}},createClient,Response,Request,AbortSignal,Date,console,fetch:async(url,opts)=>{
 if(url.includes('connectionState'))return Response.json({instance:{state:'open'}})
 sent.push(JSON.parse(opts.body));if(timeout)throw Error('timeout');return Response.json({key:{id:'msg'}})
 }})
 return {sent,states,call:(body={})=>handler(new Request('https://example.test',{method:'POST',headers:{'x-agenda-cron-token':'a'.repeat(32)},body:JSON.stringify(body)}))}
}
test('auth and dry run do not send',async()=>{const a=mock({auth:false});assert.equal((await a.call()).status,403);assert.equal(a.sent.length,0);const d=mock();await d.call({dry_run:true});assert.equal(d.sent.length,0);assert.equal(d.states.length,0)})
test('send only after claim and final consent validation',async()=>{const a=mock({allowed:false});await a.call();assert.equal(a.sent.length,0);assert.deepEqual(a.states,['sending','unavailable']);const b=mock({locked:false});await b.call();assert.equal(b.sent.length,0)})
test('15-day message includes opt-out link; uncertain never auto-retries',async()=>{const a=mock({timeout:true});await a.call();assert.equal(a.sent.length,1);assert.match(a.sent[0].text,/15 dias/);assert.match(a.sent[0].text,/cancelar-lembretes#token=/);assert.deepEqual(a.states,['sending','uncertain'])})
