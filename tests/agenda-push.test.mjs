import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const source = stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/onesignal-new-appointment/index.ts', import.meta.url), 'utf8').replace(/^import .*?;\n/m, ''));
const OWNER = '11111111-1111-4111-8111-111111111111';
const BARBER = '22222222-2222-4222-8222-222222222222';
const DEVICE = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';

function mock({user = BARBER, professional = {id:'barber', notifications_enabled:true}, owner = null,
    alias = BARBER, device = DEVICE, enabled = true, lookupStatus = 200, sent = {id:'message'},
    assigned = {active:true,user_id:BARBER,notifications_enabled:true,name:'Barbeiro'}} = {}) {
  let handler;
  const sends = [];
  const appointment = {id:'appointment',barbershop_id:'shop',client_name:'Teste',starts_at:'2026-12-22T12:00:00Z',status:'confirmed',service_id:'service',barber_id:'barber'};
  const createClient = () => ({
    auth: { getUser: async () => ({data:{user:user ? {id:user}:null},error:user ? null : Error('invalid')}) },
    from(table) {
      const filters = {};
      return {select(){return this},eq(k,v){filters[k]=v;return this},limit(){return this},async maybeSingle(){
        let data;
        if (table==='barbershops') data = filters.owner_id ? owner : {id:'shop',name:'Shop',owner_id:OWNER};
        if (table==='barbers') data = filters.user_id ? professional : assigned;
        if (table==='appointments') data = appointment;
        if (table==='services') data = {name:'Corte'};
        return {data,error:null};
      }};
    }
  });
  vm.runInNewContext(source,{Deno:{serve(fn){handler=fn},env:{get(k){return k==='AGENDA_WEBHOOK_SECRET'?'secret':'configured'}}},createClient,
    Response,Request,TextEncoder,Uint8Array,crypto,console:{error(){},warn(){}},Date,
    fetch: async (url,init) => {
      if(url.includes('/users/by/')) {
        assert.ok(url.endsWith('/'+user));
        return new Response(JSON.stringify({identity:{external_id:alias},subscriptions:[{id:device,type:'ChromePush',enabled,token:'push-token'}]}),{status:lookupStatus});
      }
      sends.push(JSON.parse(init.body));return new Response(JSON.stringify(sent));
    }
  });
  const call = async (body,headers={Authorization:'Bearer token'}) => {
    const response=await handler(new Request('https://example.com',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)}));
    return {status:response.status,body:await response.json()};
  };
  return {call,sends};
}
test('webhook requires secret; user token cannot submit arbitrary appointment',async()=>{
  const x=mock();
  assert.equal((await x.call({record:{id:'appointment',barbershop_id:'shop'}},{})).status,401);
  assert.equal((await x.call({record:{id:'appointment',barbershop_id:'shop'}})).status,401);
  assert.equal(x.sends.length,0);
});
test('test/status require valid staff authentication',async()=>{
  assert.equal((await mock({user:null}).call({action:'status',subscription_id:DEVICE})).status,401);
  assert.equal((await mock({professional:null}).call({action:'status',subscription_id:DEVICE})).status,403);
});
test('valid remote subscription confirmed; mismatched or disabled account not verified',async()=>{
  assert.equal((await mock().call({action:'status',subscription_id:DEVICE})).body.verified,true);
  assert.equal((await mock({alias:OTHER}).call({action:'status',subscription_id:DEVICE})).body.verified,false);
  assert.equal((await mock({enabled:false}).call({action:'status',subscription_id:DEVICE})).body.verified,false);
  assert.equal((await mock({lookupStatus:404}).call({action:'status',subscription_id:DEVICE})).body.reason,'account_not_linked');
  assert.equal((await mock({professional:{id:'barber',notifications_enabled:false}}).call({action:'status',subscription_id:DEVICE})).body.reason,'disabled_by_shop');
});
test('test sends only to an enabled subscription verified under authenticated user, with dedupe key',async()=>{
  const x=mock();
  assert.equal((await x.call({action:'test',subscription_id:OTHER})).body.verified,false);
  assert.equal(x.sends.length,0);
  assert.equal((await x.call({action:'test',subscription_id:DEVICE,user_id:OTHER})).body.testAccepted,true);
  assert.equal((await x.call({action:'test',subscription_id:DEVICE})).body.testAccepted,true);
  assert.deepEqual(x.sends[0].include_subscription_ids,[DEVICE]);
  assert.equal(x.sends[0].idempotency_key,x.sends[1].idempotency_key);
  assert.equal((await mock({sent:{id:'',errors:['No recipients']}}).call({action:'test',subscription_id:DEVICE})).body.testAccepted,false);
});
test('appointment alerts target assigned barber and owner, never other professionals',async()=>{
  const x=mock();
  const r=await x.call({record:{id:'appointment',barbershop_id:'shop'}},{'x-agenda-webhook-secret':'secret'});
  assert.equal(r.body.success,true);
  assert.deepEqual(x.sends[0].include_aliases.external_id,[OWNER,BARBER]);
  const unlinked=mock({assigned:{active:true,user_id:null,notifications_enabled:true}});
  const result=await unlinked.call({record:{id:'appointment',barbershop_id:'shop'}},{'x-agenda-webhook-secret':'secret'});
  assert.equal(result.body.barber_has_login,false);
  assert.deepEqual(unlinked.sends[0].include_aliases.external_id,[OWNER]);
});
test('provider HTTP 200 with invalid aliases is not falsely reported as success',async()=>{
  const x=mock({sent:{id:'message',errors:{invalid_aliases:{external_id:[OWNER]}}}});
  const r=await x.call({record:{id:'appointment',barbershop_id:'shop'}},{'x-agenda-webhook-secret':'secret'});
  assert.equal(r.body.success,false);
  assert.equal(r.body.accepted_count,1);
  const y=mock({sent:{id:'message',errors:{invalid_aliases:{external_id:[OWNER,BARBER]}}}});
  const rejected=await y.call({record:{id:'appointment',barbershop_id:'shop'}},{'x-agenda-webhook-secret':'secret'});
  assert.equal(rejected.status,422);
  assert.equal(rejected.body.success,false);
});
