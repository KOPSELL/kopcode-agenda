import {createClient} from 'npm:@supabase/supabase-js@2'
import {sendOwnerReport} from './sender.ts'
const env=(k:string)=>Deno.env.get(k)||''
const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'))
const prefs=()=>db.from('owner_reports'), log=()=>db.from('owner_report_log')
const reply=(data:any)=>Response.json(data,{headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,x-client-info,content-type','Cache-Control':'no-store'}})
const date=(d:Date)=>d.toISOString().slice(0,10)
const br=(s:string)=>s.split('-').reverse().join('/')
const money=(n:number)=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
function check(r:any){if(r.error)throw Error('Banco');return r.data}
async function deliver(p:any,kind:string,t:Date){
 const test=kind==='Teste'
 const end=new Date(t)
 if(!test)end.setUTCDate(end.getUTCDate()-1)
 const start=new Date(end)
 if(kind==='Semanal')start.setUTCDate(start.getUTCDate()-6)
 if(kind==='Mensal')start.setUTCDate(1)
 const d=date(start),e=date(end)
 const shop=check(await db.from('barbershops').select('name').eq('id',p.shop).eq('owner_id',p.uid).eq('active',true).maybeSingle())
 if(!shop||!p.phone||p.pin)return 'Indisponível'
 const key={shop:p.shop,uid:p.uid,kind,period:e}
 if(!test){
 const insert=await log().insert(key)
 if(insert.error?.code==='23505')return 'Já processado'
 check(insert)
 }else check(await log().upsert({...key,created:new Date().toISOString(),status:'Processando'}))
 let status='Falha'
 try{
 const a=check(await db.rpc('owner_report_totals',{s:p.shop,d,e}))
 const revenue=a.services+a.products+a.subs
 const counts=await db.from('appointments').select('id',{count:'exact',head:true}).eq('barbershop_id',p.shop).gte('starts_at',d+'T00:00:00-03:00').lt('starts_at',date(new Date(end.getTime()+86400000))+'T00:00:00-03:00')
 const cancelled=await db.from('appointments').select('id',{count:'exact',head:true}).eq('barbershop_id',p.shop).eq('status','cancelled').gte('starts_at',d+'T00:00:00-03:00').lt('starts_at',date(new Date(end.getTime()+86400000))+'T00:00:00-03:00')
 const volume=counts.count!=null&&cancelled.count!=null?['Agendamentos sem cancelamentos: '+(counts.count-cancelled.count),'Cancelados: '+cancelled.count]:[]
 const text=['*AgendaKopcode • '+kind+'*',shop.name,br(d)+(d===e?'':' a '+br(e)),'','*Faturamento '+money(revenue)+'*','Resultado estimado '+money(revenue-a.cost-a.commission-a.expenses),'',...volume,'Concluídos: '+a.count,'','Serviços '+money(a.services),'Produtos '+money(a.products),'Assinaturas '+money(a.subs),'Custo dos produtos '+money(a.cost),'Comissões '+money(a.commission),'Despesas '+money(a.expenses)].join('\n')
 const fresh=check(await prefs().select('*').match({shop:p.shop,uid:p.uid,phone:p.phone}).is('pin',null).maybeSingle())
 if(fresh)await sendOwnerReport({role:'owner',shopId:p.shop,verifiedPhone:p.phone,reportsEnabled:test||fresh[({Diário:'daily',Semanal:'weekly',Mensal:'monthly'} as any)[kind]]},{shopId:p.shop,text})
 if(fresh)status='Aceito pela Evolution'
 }catch{}
 check(await log().update({status}).match(key))
 return status
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return reply({})
 try{
 const now=Date.now(),t=new Date(now-10800000),time=t.toISOString().slice(11,16)
 const cron=req.headers.get('x-agenda-cron-token')
 const b=await req.json()
 if(cron&&cron.length>=25&&check(await db.rpc('agenda_reminder_is_authorized',{p_token:cron}))===true){
 if(b.health){
 if(!env('AGENDA_REPORT_BOT_KEY'))return reply({state:'missing'})
 const r=await fetch(env('EVOLUTION_API_URL').replace(/\/+$/,'')+'/instance/connectionState/BOT',{headers:{apikey:env('AGENDA_REPORT_BOT_KEY')},redirect:'error'})
 return reply({http:r.status,state:r.ok?(await r.json()).instance?.state:'error'})
 }
 const list=check(await prefs().select('*').eq('at_time',time).is('pin',null).or('daily.eq.true,weekly.eq.true,monthly.eq.true'))
 for(const p of list){
 if(p.daily)await deliver(p,'Diário',t)
 if(p.weekly&&p.weekday===t.getUTCDay())await deliver(p,'Semanal',t)
 if(p.monthly&&t.getUTCDate()===1)await deliver(p,'Mensal',t)
 }
 return reply({ok:true})
 }
 const token=req.headers.get('Authorization')?.replace(/^Bearer /,'')
 if(!token||!b.shop)return reply({error:'Sessão inválida'})
 const uid=(await db.auth.getUser(token)).data.user?.id,shop=b.shop
 const ownerShop=uid&&check(await db.from('barbershops').select('id,phone').eq('id',shop).eq('owner_id',uid).maybeSingle())
 if(!ownerShop)return reply({denied:true})
 const registered=String(ownerShop.phone||'').replace(/\D/g,'').replace(/^55(?=\d{10,11}$)/,'')
 const suggestedPhone=/^[1-9]\d9?\d{8}$/.test(registered)?'55'+registered:''
 const match={shop,uid}
 const read=async()=>check(await prefs().select('*').match(match).maybeSingle())
 let p=await read(),message=''
 if(b.action==='dismiss'){
  if(!p){
   check(await prefs().upsert({...match,prompt_done:true},{ignoreDuplicates:true}))
  }else if(!p.prompt_done){
   check(await prefs().update({prompt_done:true,phone:null,pin:null,daily:false,weekly:false,monthly:false}).match({...match,prompt_done:false}))
  }
 }
 if(b.action==='code'){
 const phone='55'+String(b.phone).replace(/\D/g,'').replace(/^55(?=\d{10,11}$)/,'')
 if(!/^55[1-9]\d9?\d{8}$/.test(phone))return reply({error:'Informe DDD e número.'})
 if(Date.parse(p?.expires)>now+240000)return reply({error:'Aguarde um minuto para pedir outro código.'})
 const pin=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000)
 check(await prefs().upsert({...match,phone,pin,expires:new Date(now+300000).toISOString(),tries:0,prompt_done:p?.prompt_done??false,daily:p?.phone?(p.daily??true):true,weekly:p?.weekly??false,monthly:p?.monthly??false,at_time:p?.at_time??"08:00",weekday:p?.weekday??1}))
 const r=await fetch(env('EVOLUTION_API_URL').replace(/\/+$/,'')+'/message/sendText/BOT',{method:'POST',redirect:'error',headers:{apikey:env('AGENDA_REPORT_BOT_KEY'),'Content-Type':'application/json'},body:JSON.stringify({number:phone,text:'AgendaKopcode • Código para receber relatórios financeiros: '+pin+'. Válido por 5 minutos. Não compartilhe.'})})
 if(!r.ok||!(await r.json()).key?.id)return reply({error:'Falha ao enviar código. Confira o BOT.'})
 message='Código enviado. Confira seu WhatsApp.'
 }
 if(b.action==='verify'){
 if(!p?.pin||Date.parse(p.expires)<now||p.tries>=5)return reply({error:'Solicite um novo código.'})
 const valid=p.pin===b.code
 check(await prefs().update(valid?{pin:null,prompt_done:true}:{tries:p.tries+1}).match({...match,pin:p.pin,tries:p.tries}).select().single())
 if(!valid)return reply({error:'Código incorreto.'})
 message=p.daily?'Número confirmado. Relatório diário ativo às '+p.at_time+' (Brasília).':'Número confirmado. Preferências mantidas.'
 }
 if(['save','test'].includes(b.action)){
 if(!p?.phone||p.pin)return reply({error:'Confirme o WhatsApp primeiro.'})

 if(b.action==='save'){
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.at_time)||![0,1,2,3,4,5,6].includes(b.weekday))return reply({error:'Confira dia e horário.'})
 check(await prefs().update({daily:!!b.daily,weekly:!!b.weekly,monthly:!!b.monthly,at_time:b.at_time,weekday:b.weekday}).match({...match,phone:p.phone}).is('pin',null).select().single())
 message='Preferências salvas.'
 }else{
 if(Date.parse(p.last_test)>now-60000)return reply({error:'Aguarde um minuto.'})
 check(await prefs().update({last_test:new Date().toISOString()}).match(match))
 message=await deliver(p,'Teste',t)
 }}
 p=await read()
 const history=check(await log().select('kind,period,status,created').match(match).order('created',{ascending:false}).limit(10))
 return reply({message,history,suggestedPhone,showPrompt:!p?.prompt_done&&(!p?.phone||!!p.pin),verified:!!p?.phone&&!p.pin,phone:p?.phone,at_time:p?.at_time,weekday:p?.weekday,daily:p?.daily,weekly:p?.weekly,monthly:p?.monthly})
 }catch{return reply({error:'Não foi possível concluir a operação.'})}
})