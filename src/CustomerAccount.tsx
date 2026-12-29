import {useEffect,useState} from 'react'
import {CalendarCheck,CalendarDays,Clock3,Gift,History,LogOut,RefreshCw,Scissors,ShieldCheck,UserRound,Wallet,ArrowRight} from 'lucide-react'
import {supabase} from './lib/supabase'
import {appointmentStatus,brasilDate,brasilTime,brMoney,initials} from './customerAccountModel'
import type {CustomerAccountData,CustomerAppointment} from './customerAccountModel'
import './customer-account.css'

type Member={id:string;plan_name:string;status:string;used:number;cuts_limit:number;ends_at?:string|null}
type Props={slug:string;accountCode?:string;accountSyncError?:boolean;customer:{name:string;phone:string;token:string};memberships:Member[];hasPlans:boolean;membershipError?:boolean;membershipLoading?:boolean;onRefreshMemberships:()=>void;onRepeat:(a:CustomerAppointment)=>void;canRepeat:(a:CustomerAppointment)=>boolean;onForget:()=>void}
const phoneLabel=(phone:string)=>phone.length===11?'('+phone.slice(0,2)+') '+phone.slice(2,7)+'-'+phone.slice(7):phone
function Booking({a}:{a:CustomerAppointment}){
 return <article className="ca-appointment"><div className="ca-date"><CalendarDays size={17}/><strong>{brasilDate(a.starts_at)}</strong><small>{brasilTime(a.starts_at)}</small></div><div className="ca-appointment-body"><strong>{a.service||'Serviço'}</strong><small>{a.barber||'Profissional'}</small><small>{a.membership?'Incluído na assinatura':a.price!==null?brMoney(Number(a.price)):'Valor não registrado'}</small></div><span className={'ca-status ca-'+a.status}>{appointmentStatus[a.status]||'Status indisponível'}</span></article>
}
export default function CustomerAccount({slug,customer,accountCode,accountSyncError,memberships,hasPlans,membershipError,membershipLoading,onRefreshMemberships,onRepeat,canRepeat,onForget}:Props){
 const [data,setData]=useState<CustomerAccountData|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),[refresh,setRefresh]=useState(0),[view,setView]=useState<'all'|'completed'|'cancelled'>('all'),[limit,setLimit]=useState(5)
 useEffect(()=>{
  let active=true,running=false
  const load=async()=>{
   if(running)return
   running=true;setLoading(true);setError(false)
   try{
    const r=await supabase.rpc('customer_account_details',{p_slug:slug,p_token:customer.token})
    if(active){if(r.error||!r.data){setError(true)}else setData(r.data as CustomerAccountData)}
   }catch{if(active)setError(true)}finally{running=false;if(active)setLoading(false)}
  }
  setData(null);void load()
  window.addEventListener('focus',load)
  return()=>{active=false;window.removeEventListener('focus',load)}
 },[slug,customer.token,refresh])
 const history=data?.history.filter(a=>view==='all'||(view==='completed'?a.status==='completed':a.status==='cancelled'||a.status==='no_show'))||[]
 const member=memberships.find(m=>m.status==='active'&&m.ends_at&&Date.parse(m.ends_at)>Date.now())
 return <section id="customer-account" className="booking-account ca-account" aria-label="Minha área de cliente">
  <header className="ca-header"><div className="ca-avatar" aria-hidden="true">{initials(customer.name)||<UserRound/>}</div><div className="ca-identity"><small>Minha conta</small><h2>Olá, {customer.name.split(' ')[0]}!</h2><p>{customer.name} · {phoneLabel(customer.phone)}</p></div><button type="button" className="btn btn-outline btn-sm ca-refresh" aria-label="Atualizar minha área" title="Atualizar minha área" disabled={loading} onClick={()=>{setRefresh(x=>x+1);onRefreshMemberships()}}><RefreshCw size={16} className={loading?'spin':''}/></button></header>
  {accountCode&&<p className="ca-muted"><strong>Código da conta: {accountCode}</strong> · Informe ao barbeiro se houver outra conta com o mesmo nome ou telefone.</p>}
  {accountSyncError&&<p className="ca-muted" role="status">Não foi possível disponibilizar seu cadastro para o barbeiro. Reabra esta página para tentar novamente.</p>}
  <div className="ca-actions"><a href="#booking-flow" className="btn btn-primary"><CalendarCheck size={17}/> Novo agendamento</a><button className="btn btn-outline" type="button" onClick={onForget}><LogOut size={16}/> Trocar cliente</button></div>
  {error?<div className="ca-empty" role="alert"><strong>Não foi possível carregar seus agendamentos.</strong><button className="btn btn-outline" type="button" onClick={()=>setRefresh(x=>x+1)}>Tentar novamente</button></div>:!data?<p className="ca-empty" role="status">Consultando seus agendamentos...</p>:<>
   <div className="ca-metrics"><div><CalendarDays size={17}/><strong>{data.upcoming_count}</strong><small>Próximos</small></div><div><Scissors size={17}/><strong>{data.completed}</strong><small>Concluídos</small></div><div><History size={17}/><strong>{data.total}</strong><small>Total</small></div></div>
   <div className="ca-section"><h3><Clock3 size={18}/> Próximos agendamentos</h3>{data.upcoming.length?<>{data.upcoming.slice(0,5).map(a=><Booking key={a.id} a={a}/>)}{data.upcoming_count>5&&<details><summary>Ver mais próximos horários</summary>{data.upcoming.slice(5).map(a=><Booking key={a.id} a={a}/>)}{data.upcoming_count>data.upcoming.length&&<small>Exibindo os 25 próximos horários.</small>}</details>}</>:<p className="ca-empty">Você não tem horários futuros. Escolha um horário quando quiser voltar.</p>}</div>
   {data.last_completed&&canRepeat(data.last_completed)&&<div className="ca-repeat"><div><small>Último atendimento · {brasilDate(data.last_completed.starts_at)}</small><strong>{data.last_completed.service} · {data.last_completed.barber}</strong></div><button type="button" className="btn btn-outline" onClick={()=>onRepeat(data.last_completed!)}>Agendar novamente <ArrowRight size={15}/></button></div>}
   {(data.last_stamp||data.prizes.length>0||data.loyalty_points!==0)&&<div className="ca-section"><h3><Gift size={18}/> Minha fidelidade</h3>{data.last_stamp&&<div className="ca-fidelity"><div><strong>{data.last_stamp.stamp}/{data.last_stamp.goal} cortes</strong><small>Registro de {brasilDate(data.last_stamp.created)}</small></div><div className="ca-track"><span style={{width:Math.max(0,Math.min(100,100*data.last_stamp.stamp/data.last_stamp.goal))+'%'}}/></div><p>Prêmio deste ciclo: <strong>{data.last_stamp.prize}</strong></p></div>}{data.loyalty_points!==0&&<p className="ca-muted">{data.loyalty_points} pontos registrados nos atendimentos vinculados ao dispositivo.</p>}{data.prizes.map((p,i)=><div className="ca-prize" key={p.created+'-'+i}><Gift size={17}/><div><strong>{p.prize}</strong><small>{p.redeemed?'Entregue em '+brasilDate(p.redeemed):'Prêmio conquistado · confirme a retirada na barbearia'}</small></div></div>)}</div>}
   <div className="ca-section"><div className="ca-history-title"><h3><History size={18}/> Meu histórico</h3><select aria-label="Filtrar histórico" value={view} onChange={e=>{setView(e.target.value as typeof view);setLimit(5)}}><option value="all">Todos</option><option value="completed">Concluídos</option><option value="cancelled">Cancelados e faltas</option></select></div>{history.length?history.slice(0,limit).map(a=><Booking key={a.id} a={a}/>):<p className="ca-empty">Nenhum agendamento neste filtro.</p>}{history.length>limit&&<button type="button" className="btn btn-outline btn-full" onClick={()=>setLimit(x=>x+10)}>Mostrar mais</button>}{data.past_count>data.history.length&&<small className="ca-muted">Últimos 100 registros do histórico.</small>}</div>
  </>}
  {(hasPlans||memberships.length>0)&&<div className="ca-section"><h3><Wallet size={18}/> Minha assinatura</h3>{membershipLoading?<p className="ca-muted" role="status">Consultando assinatura…</p>:membershipError?<p className="ca-muted">Não foi possível consultar sua assinatura.</p>:member?<div className="ca-fidelity"><strong>{member.plan_name}</strong><p>{Math.max(0,member.cuts_limit-member.used)} de {member.cuts_limit} cortes disponíveis</p><div className="ca-track"><span style={{width:Math.max(0,Math.min(100,100*member.used/Math.max(1,member.cuts_limit)))+'%'}}/></div>{member.ends_at&&<small>Válida até {brasilDate(member.ends_at)}</small>}</div>:<p className="ca-muted">{memberships.some(m=>m.status==='pending')?'Você tem uma solicitação aguardando ativação.':'Nenhuma assinatura ativa.'}</p>}{hasPlans&&<a className="btn btn-outline btn-full" href="#cut-subscription-plans">Ver planos e minhas assinaturas</a>}</div>}
  {data?.return_optout_token&&<a className="booking-inline-action" href={'/cancelar-lembretes#token='+data.return_optout_token}>Cancelar lembretes de retorno pelo WhatsApp</a>}
  <p className="ca-privacy"><ShieldCheck size={15}/> Histórico vinculado a este navegador e a esta barbearia.</p>
 </section>
}
