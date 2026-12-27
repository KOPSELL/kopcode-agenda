import {createClient} from 'npm:@supabase/supabase-js@2'
const env=(key:string)=>Deno.env.get(key)||''
const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'))
Deno.serve(async req=>{
 const token=req.headers.get('x-agenda-cron-token')||''
 if(token.length<25||(await db.rpc('agenda_reminder_is_authorized',{p_token:token})).data!==true)return new Response('Forbidden',{status:403})
 const api=env('EVOLUTION_API_KEY'),base=env('EVOLUTION_API_URL').replace(/\/+$/,'')
 if(!api||!base.startsWith('https://'))return new Response('Integration unavailable',{status:503})
 const {data,error}=await db.from('agenda_due_returns').select('*').limit(6)
 if(error)return new Response('Queue unavailable',{status:500})
 if((await req.json()).dry_run===true)return Response.json({ready:true,count:data.length})
 for(const job of data){
  if(!/^[a-z0-9-]+$/.test(job.slug)||job.instance_name!=='ak-'+job.shop.replaceAll('-','').slice(0,20))continue
  const instance=encodeURIComponent(job.instance_name)
  const headers={apikey:api,'Content-Type':'application/json'}
  try{
   const r=await fetch(base+'/instance/connectionState/'+instance,{headers,redirect:'error',signal:AbortSignal.timeout(4000)})
   if(!r.ok||(await r.json()).instance?.state!=='open')continue
  }catch{continue}
  const {data:fresh}=await db.from('agenda_due_returns').select('appointment').match({appointment:job.appointment,phone:job.phone,instance_name:job.instance_name}).maybeSingle()
  if(!fresh)continue
  const {data:locked}=await db.from('agenda_returns').update({state:'sending',processed_at:new Date().toISOString()}).match({appointment:job.appointment,state:'waiting'}).select('appointment').maybeSingle()
  if(!locked)continue
  const {data:stillSending}=await db.from('agenda_returns').select('appointment').match({appointment:job.appointment,state:'sending'}).maybeSingle()
  if(!stillSending)continue
  let state='uncertain'
  try{
   const days=job.delay_days===15?15:30
   const text='Oi! 💈 Aqui é da '+job.name+'. Já faz '+days+' dias desde o seu atendimento. Quer reservar um novo horário?\n\nhttps://agenda.kopcode.com.br/b/'+job.slug+(job.stop_code?'\n\nPara deixar de receber lembretes de retorno: https://agenda.kopcode.com.br/retorno#token='+job.stop_code:'\n\nEste é o lembrete único que você pediu no agendamento.')
   const r=await fetch(base+'/message/sendText/'+instance,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(8000),body:JSON.stringify({number:'55'+job.phone,text})})
   state=r.ok&&(await r.json()).key?.id?'accepted':'failed'
  }catch{}
  await db.from('agenda_returns').update({state}).match({appointment:job.appointment,state:'sending'})
 }
 return Response.json({ok:true})
})