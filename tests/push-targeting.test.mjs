import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../supabase/functions/onesignal-new-appointment/targeting.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {chooseTargets,pushSubscriptions}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const joao='a0000000-0000-4000-8000-000000000001', pedro='a0000000-0000-4000-8000-000000000002';
const prefs=[{subscription_id:'only-joao',barber_id:joao},{subscription_id:'only-pedro',barber_id:pedro},{subscription_id:'all',barber_id:null}];
const devices=['only-joao','only-pedro','all','legacy'];
test('João and Pedro each receive only their appointments, all and legacy get both',()=>{
  assert.deepEqual(chooseTargets(devices,[],prefs,joao,false),['only-joao','all','legacy']);
  assert.deepEqual(chooseTargets(devices,[],prefs,pedro,false),['only-pedro','all','legacy']);
});
test('independent professional login is included and duplicates removed',()=>{
  assert.deepEqual(chooseTargets(devices,['staff','all'],prefs,joao,false),['only-joao','all','legacy','staff']);
});
test('owner who is also a professional cannot bypass their own filter',()=>{
  assert.deepEqual(chooseTargets(['only-joao'],['only-joao'],prefs,pedro,true),[]);
});
test('deleted/other professional remains restricted; explicit all remains eligible',()=>{
  assert.deepEqual(chooseTargets(devices,[],prefs,'a0000000-0000-4000-8000-000000000003',false),['all','legacy']);
});
test('only verified enabled push subscriptions with tokens and valid IDs are considered',()=>{
  const sub={id:joao,type:'ChromePush',enabled:true,token:'token'};
  const account={identity:{external_id:'owner'},subscriptions:[sub,sub,{...sub,id:pedro,enabled:false},{...sub,id:pedro,type:'Email'},{...sub,id:pedro,token:''},{...sub,id:'bad'}]};
  assert.deepEqual(pushSubscriptions(account,'owner'),[joao]);
  assert.deepEqual(pushSubscriptions(account,'other'),[]);
  assert.deepEqual(pushSubscriptions(null,'owner'),[]);
});
