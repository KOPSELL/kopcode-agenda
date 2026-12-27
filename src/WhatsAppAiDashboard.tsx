import { useEffect, useState } from 'react'
import { Bot, CalendarClock, CheckCircle2, CircleAlert, Clock3, MessageCircle, RefreshCw, Users } from 'lucide-react'
import { supabase } from './lib/supabase'
import './whatsapp-ai-dashboard.css'

type Summary = {
  connection:{registered:boolean;enabled:boolean;instance?:string;registered_at?:string}
  start:string|null;end:string;messages:number;clients_processed:number;last_processed:string|null
  reply_logs:number;replies_sent:number;clients_answered:number;reply_errors:number;last_reply:string|null
  support_requests:number;limit_clients:number;rescheduled:number;cancelled:number;returns_accepted:number
  return_suggestions:{id:string;name:string;days:number;state:string}[];return_suggestion_count:number;inactive_customers:number
}
const dateTime = (value:string|null|undefined) => value ? new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(value)) : 'Sem registro'
const num = (value:number|undefined) => value===undefined ? '—' : Number(value).toLocaleString('pt-BR')
export function WhatsAppAiDashboard({shopId,connected,connectionState,masked,connectionBusy}:{
  shopId:string;connected:boolean;connectionState:string;masked:string;connectionBusy:boolean
}) {
  const [days,setDays]=useState(7)
  const [data,setData]=useState<Summary|null>(null)
  const [error,setError]=useState(false)
  const [loading,setLoading]=useState(true)
  const [refresh,setRefresh]=useState(0)
  useEffect(()=>{
    let active=true, pending=false
    setLoading(true);setError(false);setData(null)
    const load=async()=>{
      if(pending || document.hidden)return
      pending=true
      try {
        const {data:result,error:problem}=await supabase.rpc('whatsapp_ai_dashboard',{p_shop:shopId,p_days:days})
        if(!active)return
        if(problem||!result){setError(true);return}
        setData(result as Summary);setError(false)
      }catch{if(active)setError(true)}
      finally{pending=false;if(active)setLoading(false)}
    }
    void load()
    const timer=window.setInterval(load,45000)
    window.addEventListener('focus',load)
    document.addEventListener('visibilitychange',load)
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',load);document.removeEventListener('visibilitychange',load)}
  },[shopId,days,refresh,connected])
  const registered=Boolean(data?.connection.registered)
  const confirmed=connected
  const status=connectionBusy?'Verificando conexão':confirmed?'WhatsApp conectado':connectionState?'Conexão não confirmada':registered?'Cadastro salvo':data?'WhatsApp não cadastrado':'Consultando cadastro'
  const hasReplyLogs=Boolean(data?.reply_logs)
  const metrics = [
    { label:'Clientes respondidos',value:hasReplyLogs?num(data?.clients_answered):'—',desc:'Números únicos com envio aceito',Icon:Users },
    { label:'Clientes processados',value:num(data?.clients_processed),desc:'Números únicos no fluxo da IA',Icon:Bot },
    { label:'Mensagens processadas',value:num(data?.messages),desc:'Entradas registradas, sem duplicar',Icon:MessageCircle },
    { label:'Respostas aceitas',value:hasReplyLogs?num(data?.replies_sent):'—',desc:'Aceitas pela API de WhatsApp',Icon:CheckCircle2 },
  ]
  return <div className="wa-ai-dashboard">
    <section className="panel wa-ai-overview">
      <div className="wa-ai-header"><div className="wa-ai-emblem"><Bot size={26}/></div><div><h3>Minha IA · Atendente virtual</h3><span className={'wa-ai-state '+(confirmed?'verified':registered?'saved':'')}><i/>{status}{confirmed&&masked?' · '+masked:''}</span></div></div>
      {registered&&<p className="wa-ai-registration">Vínculo salvo em {dateTime(data?.connection.registered_at)}. O cadastro permanece salvo ao sair do painel.</p>}
      {registered&&!confirmed&&!connectionBusy&&<small className="wa-ai-muted">O vínculo registrado não comprova que a sessão está online. Verifique a conexão para confirmar.</small>}
    </section>
    <section className="panel wa-ai-performance">
      <div className="wa-ai-section-heading"><div><h3>Desempenho da IA</h3><p>Indicadores dos registros do atendimento.</p></div><div className="wa-ai-period"><select aria-label="Período dos indicadores" value={days} onChange={e=>setDays(Number(e.target.value))}><option value={1}>Hoje</option><option value={7}>7 dias</option><option value={30}>30 dias</option><option value={0}>Todo o histórico</option></select><button type="button" className="btn btn-outline btn-sm" aria-label="Atualizar indicadores" disabled={loading} onClick={()=>setRefresh(x=>x+1)}><RefreshCw size={16} className={loading?'spin':''}/></button></div></div>
      {error?<div className="wa-ai-notice" role="alert"><CircleAlert size={17}/><span>Não foi possível consultar os indicadores. Tente atualizar.</span></div>:loading?<p className="muted" role="status">Carregando indicadores...</p>:data&&<>
        <div className="wa-ai-metrics">{metrics.map(({label,value,desc,Icon})=><article key={label}><div><span>{label}</span><Icon size={18}/></div><strong>{value}</strong><small>{desc}</small></article>)}</div>
        <div className="wa-ai-status-grid">
          <div><span>Última mensagem processada</span><strong>{dateTime(data.last_processed)}</strong></div>
          <div><span>Última resposta aceita</span><strong>{dateTime(data.last_reply)}</strong></div>
          <div><span>Pedidos de atendimento humano</span><strong>{num(data.support_requests)}</strong></div>
          <div><span>Clientes no limite diário</span><strong>{num(data.limit_clients)}</strong></div>
          <div><span>Remarcações pela IA</span><strong>{num(data.rescheduled)}</strong></div>
          <div><span>Cancelamentos pela IA</span><strong>{num(data.cancelled)}</strong></div>
          <div><span>Falhas de resposta registradas</span><strong>{hasReplyLogs?num(data.reply_errors):'—'}</strong></div>
          <div><span>Lembretes de retorno aceitos</span><strong>{num(data.returns_accepted)}</strong></div>
        </div>
        {!hasReplyLogs&&<div className="wa-ai-notice"><CircleAlert size={17}/><span>Sem registros de envio de respostas neste período. Isso não comprova ausência de atendimentos. Os envios precisam ser registrados pelo fluxo do n8n.</span></div>}
        {data.messages===0&&<small className="wa-ai-muted">Nenhuma entrada foi registrada pelo controle da IA neste período.</small>}
      </>}
    </section>
    {data&&!error&&<section className="panel wa-ai-returns">
      <div className="wa-ai-section-heading"><div><h3><CalendarClock size={19}/> Sugestões de repescagem</h3><p>Clientes sem novo horário após 15 dias.</p></div><span className="wa-ai-count">{num(data.return_suggestion_count)} sugestões</span></div>
      <div className="wa-ai-notice"><Clock3 size={17}/><span>{num(data.inactive_customers)} cliente(s) no CRM sem visita há 15 dias ou mais. A lista abaixo inclui lembretes de retorno registrados, somente com autorização registrada, respeitando o descadastro e novas reservas. Nenhum envio adicional é disparado automaticamente por este painel.</span></div>
      {data.return_suggestions.length?<div className="wa-ai-return-list">{data.return_suggestions.map(item=><article key={item.id}><div className="wa-ai-person-icon"><Users size={17}/></div><div><strong>{item.name}</strong><small>Última visita há {item.days} dias</small></div><span>{item.state==='waiting'?'Aguardando lembrete':item.state==='failed'?'Falha no envio':'Envio não confirmado'}</span></article>)}</div>:<p className="wa-ai-empty">Nenhum lembrete pendente para sugerir no momento.</p>}
      {data.return_suggestion_count>data.return_suggestions.length&&<small className="wa-ai-muted">Exibindo as {data.return_suggestions.length} oportunidades mais antigas.</small>}
      <p className="wa-ai-muted">Sugestão: convide o cliente a reservar um novo horário pelo link da barbearia, respeitando a preferência de contato. Verifique o estado do lembrete antes de entrar em contato.</p>
    </section>}
  </div>
}
