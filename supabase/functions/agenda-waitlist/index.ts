import {createClient} from 'npm:@supabase/supabase-js@2'
const env=(key:string)=>Deno.env.get(key)||''
const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}})
const format=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})
const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'})
const localTime=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
Deno.serve(async req=>{
 if(req.method!=='POST')return new Response('Method not allowed',{status:405})
 const token=req.headers.get('x-agenda-cron-token')||''
 if(token.length<25||(await db.rpc('agenda_reminder_is_authorized',{p_token:token})).data!==true)return new Response('Forbidden',{status:403})
 const api=env('EVOLUTION_API_KEY'),base=env('EVOLUTION_API_URL').replace(/\/+$/,'')
 if(!api||!base.startsWith('https://'))return new Response('Integration unavailable',{status:503})
 const payload=await req.json().catch(()=>({}))
 if(payload.dry_run===true)return Response.json({ready:true})
 let processed=0
 for(let i=0;i<3;i++){
  const {data:job,error}=await db.rpc('agenda_waitlist_claim')
  if(error)return new Response('Queue unavailable',{status:500})
  if(!job)break
  const finish=async(state:string)=>{const {error}=await db.rpc('agenda_waitlist_outcome',{p_offer:job.id,p_state:state});if(error)console.warn('waitlist outcome unavailable')}
  if(!/^[a-z0-9-]+$/.test(job.slug)||!/^ak-[0-9a-f]{20}$/.test(job.instance_name)||!/^\d{11}$/.test(job.phone)){await finish('failed');continue}
  const instance=encodeURIComponent(job.instance_name),headers={apikey:api,'Content-Type':'application/json'}
  try{
   const state=await fetch(base+'/instance/connectionState/'+instance,{headers,redirect:'error',signal:AbortSignal.timeout(4000)})
   if(!state.ok||(await state.json()).instance?.state!=='open'){await finish('offline');continue}
  }catch{await finish('offline');continue}
  const check=await db.rpc('agenda_waitlist_validate',{p_offer:job.id})
  if(check.error||check.data!==true){await finish('unavailable');continue}
  const starts=new Date(job.starts_at)
  const params=new URLSearchParams({service:job.service,barber:job.barber,date:localDate.format(starts),time:localTime.format(starts)})
  const text='💈 Surgiu uma vaga na '+job.shop_name+'!\n'+format.format(starts)+' • '+job.barber_name+' • '+job.service_name+'\n\nVocê pediu para avisarmos se surgisse um horário. Confirme sua reserva pelo link nos próximos 10 minutos, enquanto estiver disponível:\nhttps://agenda.kopcode.com.br/b/'+job.slug+'?'+params.toString()+'\n\nA vaga não está bloqueada; se não reservar, chamaremos o próximo da lista. Este é um aviso único da sua solicitação.'
  let outcome='uncertain'
  try{
   const response=await fetch(base+'/message/sendText/'+instance,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(8000),body:JSON.stringify({number:'55'+job.phone,text})})
   if(response.ok){outcome=(await response.json()).key?.id?'accepted':'uncertain'}
   else if(response.status>=400&&response.status<500&&response.status!==429)outcome='failed'
  }catch{/* unknown result; never resend the same message */}
  await finish(outcome);processed++
 }
 return Response.json({ok:true,processed})
})
