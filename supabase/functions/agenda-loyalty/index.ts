import {createClient} from 'npm:@supabase/supabase-js@2'
const env=(k:string)=>Deno.env.get(k)||''
const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'))
function message(name:string,stamp:number,goal:number,prize:string){
 const left=goal-stamp
 return '💈 *'+name+'*\nObrigado pela visita! Seu atendimento foi concluído.\n\n'+
 (left===0?'🎉 Parabéns! Você completou '+goal+' cortes e ganhou *'+prize+'*. Fale com a equipe para retirar seu prêmio.':
 '⭐ Fidelidade • '+stamp+'/'+goal+'\n'+(left===1?'Falta 1 corte':'Faltam '+left+' cortes')+' para o seu prêmio de fidelidade: *'+prize+'*.') 
}
Deno.serve(async req=>{
 const done=(status:string)=>Response.json({status})
 const {ticket}=await req.json().catch(()=>({}))
 if(ticket==='probe')return done('teste sem envio')
 if(typeof ticket!=='string'||!/^[a-f0-9-]{36}$/.test(ticket))return done('invalid')
 const stamps=()=>db.from('ak_stamps')
 const {data:j}=await stamps().select('*').eq('ticket',ticket).eq('state','queued').gt('created',new Date(Date.now()-3600000).toISOString()).maybeSingle()
 if(!j)return done('ignored')
 const match={barbershop_id:j.shop}
 const [{data:c},{data:b},{data:w},{data:a},{data:cfg}]=await Promise.all([
 db.from('crm_customers').select('phone').match({...match,id:j.customer}).maybeSingle(),
 db.from('barbershops').select('name').match({id:j.shop,active:true}).maybeSingle(),
 db.from('whatsapp_connections').select('instance_name').match({...match,active:true}).maybeSingle(),
 db.from('appointments').select('client_phone').match({...match,id:j.appointment,status:'completed'}).maybeSingle(),
 db.from('ak_rewards').select('enabled').eq('shop',j.shop).maybeSingle()])
 if(!a||!b||!c||!cfg?.enabled)return done('ignored')
 const phone=c.phone.replace(/^55(?=\d{10,11}$)/,'')
 if(!/^[1-9]\d9?\d{8}$/.test(phone)||a.client_phone?.replace(/\D/g,'')!==c.phone){
 await stamps().update({state:'invalid'}).eq('ticket',ticket);return done('invalid')}
 const instance='ak-'+j.shop.replaceAll('-','').slice(0,20)
 const base=env('EVOLUTION_API_URL').replace(/\/+$/,''),headers={apikey:env('EVOLUTION_API_KEY'),'Content-Type':'application/json'}
 if(w?.instance_name!==instance||!base.startsWith('https://')||!headers.apikey)return done('queued')
 try{
 const r=await fetch(base+'/instance/connectionState/'+instance,{headers,redirect:'error',signal:AbortSignal.timeout(5000)})
 if(!r.ok||(await r.json()).instance?.state!=='open')return done('queued')
 }catch{return done('queued')}
 const {data:lock}=await stamps().update({state:'sending'}).match({ticket,state:'queued'}).select('appointment').maybeSingle()
 if(!lock)return done('ignored')
 let state='uncertain'
 try{
 const r=await fetch(base+'/message/sendText/'+instance,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(12000),body:JSON.stringify({number:'55'+phone,text:message(b.name,j.stamp,j.goal,j.prize)})})
 state=r.ok&&(await r.json()).key?.id?'accepted':'failed'
 }catch{}
 await stamps().update({state}).eq('ticket',ticket)
 return done(state)
})