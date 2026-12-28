import { useEffect, useState } from 'react'
import { CalendarClock, CheckCircle2, Clock3, MessageCircle, RefreshCw, TrendingUp, Users, Wallet } from 'lucide-react'
import { supabase } from './lib/supabase'
import './recovery-dashboard.css'

const periods:Record<string,string>={any:'Qualquer período',morning:'Manhã',afternoon:'Tarde',evening:'Noite'}
const states:Record<string,string>={waiting:'Aguardando vaga',offered:'Na vez de receber aviso',booked:'Horário recuperado',declined:'Retirado da lista',expired:'Expirado',failed:'Falha no envio',accepted:'Envio aceito',uncertain:'Envio não confirmado',sending:'Enviando'}
const date=(d:string)=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short'}).format(new Date(d+'T12:00:00-03:00'))
const money=(v:number)=>Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v||0)
type Entry={id:string;name:string;day:string;period:string;state:string;offer_state:string|null;barber:string;service:string}
type Waitlist={enabled:boolean;linked:boolean;waiting:number;offered:number;recovered:number;revenue:number;entries:Entry[]}
type Returns={inactive_customers:number;return_suggestion_count:number;returns_accepted:number;return_suggestions:{id:string;name:string;days:number;state:string}[]}
type PublicStatus={enabled:boolean;entry?:{id:string;state:string;period:string}|null}

export function RecoveryDashboard({shopId}:{shopId:string}) {
 const [data,setData]=useState<Waitlist|null>(null)
 const [returns,setReturns]=useState<Returns|null>(null)
 const [error,setError]=useState('')
 const [returnError,setReturnError]=useState(false)
 const [busy,setBusy]=useState(false)
 const [refresh,setRefresh]=useState(0)
 const [view,setView]=useState<'active'|'all'>('active')
 useEffect(()=>{
  let active=true,pending=false
  setError('');setReturnError(false)
  const load=async()=>{
   if(!active||pending||document.hidden)return
   pending=true
   try{
    const [wait,ret]=await Promise.all([supabase.rpc('agenda_waitlist_dashboard',{p_shop:shopId}),supabase.rpc('minha_ia_kopcode',{p_shop:shopId,p_days:30})])
    if(!active)return
    if(wait.error||!wait.data)setError('Não foi possível consultar a lista de espera. Tente atualizar.')
    else{setData(wait.data as Waitlist);setError('')}
    if(ret.error||!ret.data)setReturnError(true)
    else{setReturns(ret.data as Returns);setReturnError(false)}
   }catch{if(active){setError('Não foi possível carregar a repescagem.');setReturnError(true)}}
   finally{pending=false}
  }
  void load();const timer=window.setInterval(load,30000);window.addEventListener('focus',load)
  return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',load)}
 },[shopId,refresh])
 const enable=async()=>{
  if(!data||busy)return
  if(data.enabled&&!window.confirm('Desativar a lista de espera? As solicitações pendentes serão encerradas e nenhum novo aviso será enviado.'))return
  setBusy(true);setError('')
  try{const result=await supabase.rpc('agenda_waitlist_enable',{p_shop:shopId,p_enabled:!data.enabled});if(result.error||result.data!==true)throw Error();setRefresh(x=>x+1)}
  catch{setError('Não foi possível salvar a configuração. Tente novamente.')}finally{setBusy(false)}
 }
 const remove=async(id:string)=>{
  if(busy||!window.confirm('Retirar este cliente da lista de espera?'))return
  setBusy(true);setError('')
  try{const result=await supabase.rpc('agenda_waitlist_remove',{p_shop:shopId,p_id:id});if(result.error||result.data!==true)throw Error();setRefresh(x=>x+1)}
  catch{setError('Não foi possível retirar o cliente. Atualize a lista.')}finally{setBusy(false)}
 }
 const entries=data?.entries.filter(e=>view==='all'||e.state==='waiting'||e.state==='offered')||[]
 return <section className="content-section ak-recovery">
  <div className="page-intro"><div><span className="eyebrow">MAIS VAGAS PREENCHIDAS</span><h2>Repescagem</h2><p>Recupere oportunidades e traga clientes de volta à sua barbearia.</p></div><button type="button" className="btn btn-outline btn-sm" onClick={()=>setRefresh(x=>x+1)}><RefreshCw size={16}/> Atualizar</button></div>
  {error&&<div className="alert alert-error" role="alert">{error}</div>}
  <section className="panel ak-recovery-switch"><div className="ak-recovery-title"><CalendarClock size={24}/><div><h3>Lista de espera inteligente</h3><p>Avise quem quer cortar quando surgir uma vaga por cancelamento.</p></div></div>
   {data?<button className={data.enabled?'btn btn-outline':'btn btn-primary'} type="button" disabled={busy} onClick={()=>void enable()}>{data.enabled?'Desativar':'Ativar lista de espera'}</button>:<span className="muted">Carregando…</span>}
   <div className="ak-recovery-status"><span className={data?.enabled?'ak-recovery-on':''}>{data?.enabled?'Ativada':'Desativada'}</span><span>{data?.linked?'WhatsApp cadastrado':'WhatsApp não cadastrado'}</span></div>
   <p className="muted">Somente clientes que solicitarem o aviso entram na fila. Quando houver cancelamento, a vez é de quem entrou primeiro e possui serviço, profissional e período compatíveis. O próximo é chamado após 10 minutos se a vaga continuar disponível. A reserva depende da disponibilidade real.</p>
   {data?.enabled&&!data.linked&&<div className="alert">Conecte o WhatsApp na aba IA WhatsApp para enviar os avisos.</div>}
  </section>
  <div className="metric-grid">
   <article className="metric-card"><div><span>Aguardando vaga</span><Users size={18}/></div><strong>{data?.waiting??'—'}</strong><small>Solicitações ativas</small></article>
   <article className="metric-card"><div><span>Avisos aceitos</span><MessageCircle size={18}/></div><strong>{data?.offered??'—'}</strong><small>Últimos 30 dias · API, não entrega</small></article>
   <article className="metric-card"><div><span>Horários recuperados</span><CheckCircle2 size={18}/></div><strong>{data?.recovered??'—'}</strong><small>Últimos 30 dias · reservas vinculadas</small></article>
   <article className="metric-card"><div><span>Faturamento recuperado</span><Wallet size={18}/></div><strong>{data?money(data.revenue):'—'}</strong><small>Últimos 30 dias · cortes avulsos concluídos</small></article>
  </div>
  <section className="panel"><div className="panel-title"><div><h3>Clientes na fila</h3><p>Preferências e situação de cada solicitação.</p></div><select aria-label="Filtrar fila" value={view} onChange={e=>setView(e.target.value as 'active'|'all')}><option value="active">Ativos</option><option value="all">Histórico (30 dias)</option></select></div>
   {entries.length?entries.map(e=><article className="ak-recovery-row" key={e.id}><span className="manage-avatar"><Users size={18}/></span><div><strong>{e.name}</strong><small>{e.service} · {e.barber}</small><small>{date(e.day)} · {periods[e.period]}</small></div><div className="ak-recovery-row-actions"><span className="ak-recovery-badge">{e.state==='offered'&&e.offer_state?states[e.offer_state]||states[e.state]:states[e.state]||e.state}</span>{(e.state==='waiting'||e.state==='offered')&&<button type="button" className="btn btn-outline btn-sm" onClick={()=>void remove(e.id)} disabled={busy}>Retirar</button>}</div></article>):<div className="empty-state"><CalendarClock size={28}/><h3>{data?'Nenhum cliente nesta lista':'Consultando solicitações…'}</h3><p>Os clientes podem pedir um aviso pelo link público quando não encontrarem horário.</p></div>}
  </section>
  <section className="panel"><div className="panel-title"><div><h3>Clientes que podem voltar</h3><p>Repescagem em 15 dias para novos consentimentos (anteriores: 30 dias).</p></div><TrendingUp size={22}/></div>
   {returnError?<p role="alert">Não foi possível consultar os lembretes de retorno.</p>:<div className="ak-recovery-return-stats"><div><small>Inativos no CRM</small><strong>{returns?.inactive_customers??'—'}</strong></div><div><small>Oportunidades autorizadas</small><strong>{returns?.return_suggestion_count??'—'}</strong></div><div><small>Lembretes aceitos em 30 dias</small><strong>{returns?.returns_accepted??'—'}</strong></div></div>}
   {returns?.return_suggestions.map(r=><article className="ak-recovery-row" key={r.id}><span className="manage-avatar"><Clock3 size={18}/></span><div><strong>{r.name}</strong><small>Última visita há {r.days} dias</small></div><span className="ak-recovery-badge">{r.state==='waiting'?'Aguardando lembrete':r.state==='failed'?'Falha no envio':'Envio não confirmado'}</span></article>)}
   {returns&&!returns.return_suggestions.length&&<p className="muted">Nenhum lembrete autorizado pendente no momento.</p>}
   {returns&&returns.return_suggestion_count>returns.return_suggestions.length&&<p className="muted">Exibindo as oportunidades mais antigas.</p>}
   <p className="muted">O CRM é informativo. O envio é automático somente para clientes que autorizaram o lembrete. Descadastros são respeitados; este painel não dispara mensagens adicionais.</p>
  </section>
 </section>
}

export function WaitlistJoin({slug,day,barber,service,customer,full}:{slug:string;day:string;barber:string;service:string;customer:{name:string;phone:string;token:string};full:boolean}) {
 const [status,setStatus]=useState<PublicStatus|null>(null)
 const [period,setPeriod]=useState('any')
 const [consent,setConsent]=useState(false)
 const [busy,setBusy]=useState(false)
 const [message,setMessage]=useState('')
 const [reload,setReload]=useState(0)
 useEffect(()=>{
  let current=true
  setStatus(null);setConsent(false);setMessage('')
  supabase.rpc('agenda_waitlist_status',{p_slug:slug,p_day:day,p_token:customer.token}).then(r=>{if(current&&!r.error)setStatus(r.data as PublicStatus)})
  return()=>{current=false}
 },[slug,day,barber,service,customer.token,reload])
 const submit=async()=>{
  if(!consent||busy)return
  setBusy(true);setMessage('')
  try{const r=await supabase.rpc('agenda_waitlist_join',{p_slug:slug,p_barber:barber,p_service:service,p_day:day,p_period:period,p_name:customer.name,p_phone:customer.phone,p_token:customer.token,p_consent:true})
   if(r.error||r.data!==true){setMessage('Não foi possível entrar na lista. Confira a data e se já tem uma solicitação ou reserva nesse dia.');return}
   setStatus({enabled:true,entry:{id:'',period,state:'waiting'}});setReload(x=>x+1)
  }catch{setMessage('Não foi possível entrar na lista. Tente novamente.')}finally{setBusy(false)}
 }
 const leave=async()=>{
  if(!status?.entry?.id||busy)return
  setBusy(true);setMessage('')
  try{const r=await supabase.rpc('agenda_waitlist_leave',{p_slug:slug,p_id:status.entry.id,p_token:customer.token});if(r.error||r.data!==true)throw Error();setReload(x=>x+1)}
  catch{setMessage('Não foi possível sair da lista. Tente novamente.')}finally{setBusy(false)}
 }
 if(!status?.enabled)return null
 const entry=status.entry
 if(!full&&!entry)return null
 return <div className="ak-waitlist-public"><div className="ak-recovery-title"><CalendarClock size={23}/><div><h3>Lista de espera</h3><p>{entry?'Sua solicitação para '+date(day):'Quer receber um aviso se alguém cancelar?'}</p></div></div>
 {entry?<><strong role="status">{states[entry.state]||entry.state}</strong><p>{entry.state==='waiting'||entry.state==='offered'?'Avisaremos pelo WhatsApp se surgir uma vaga compatível. Você decide se quer reservar.':'Sua solicitação foi encerrada.'}</p>{(entry.state==='waiting'||entry.state==='offered')&&<button type="button" className="btn btn-outline btn-sm" disabled={busy||!entry.id} onClick={()=>void leave()}>Sair da lista</button>}</>:<>
  <label>Qual período você prefere?<select value={period} onChange={e=>setPeriod(e.target.value)}>{Object.entries(periods).map(([key,value])=><option value={key} key={key}>{value}</option>)}</select></label>
  <label className="ak-waitlist-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>Quero receber um único aviso pelo WhatsApp caso surja uma vaga neste dia, para o serviço e profissional selecionados.</span></label>
  <button type="button" className="btn btn-primary btn-full" disabled={!consent||busy} onClick={()=>void submit()}>{busy?'Entrando…':'Entrar na lista de espera'}</button><small>O aviso não reserva um horário. Você poderá sair da fila por este aparelho.</small></>}
 {message&&<p role="alert">{message}</p>}
 </div>
}
