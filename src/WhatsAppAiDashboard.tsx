import { useEffect, useState } from 'react'
import { Bot, CalendarClock, CheckCircle2, CircleAlert, Clock3, MessageCircle, RefreshCw, Users, Wallet, TrendingUp } from 'lucide-react'
import { supabase } from './lib/supabase'
import './whatsapp-ai-dashboard.css'

type Summary = {
  plan_valid:boolean;free_today:number;return_clients:number;return_revenue_observed:number
  waitlist:{enabled:boolean;waiting:number;offered:number;recovered:number;revenue:number}|null
  activity:{at:string;label:string}[]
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
        const {data:result,error:problem}=await supabase.rpc('minha_ia_kopcode',{p_shop:shopId,p_days:days})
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
  const currency=(value:number)=>Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value)
  const hasReplyLogs=Boolean(data?.reply_logs)
  const metrics = [
    { label:'Clientes respondidos',value:hasReplyLogs?num(data?.clients_answered):'—',desc:'Números únicos com envio aceito',Icon:Users },
    { label:'Clientes processados',value:num(data?.clients_processed),desc:'Números únicos no fluxo da IA',Icon:Bot },
    { label:'Mensagens processadas',value:num(data?.messages),desc:'Entradas registradas, sem duplicar',Icon:MessageCircle },
    { label:'Respostas aceitas',value:hasReplyLogs?num(data?.replies_sent):'—',desc:'Aceitas pela API de WhatsApp',Icon:CheckCircle2 },
  ]
  return <div className="wa-ai-dashboard">
    <section className="panel wa-ai-overview">
      <div className="wa-ai-header"><div className="wa-ai-emblem"><Bot size={26}/></div><div><h3>Status do WhatsApp</h3><span className={'wa-ai-state '+(confirmed?'verified':registered?'saved':'')}><i/>{status}{confirmed&&masked?' · '+masked:''}</span></div></div>
      {registered&&<p className="wa-ai-registration">Vínculo salvo em {dateTime(data?.connection.registered_at)}. O cadastro permanece salvo ao sair do painel.</p>}
      {registered&&!confirmed&&!connectionBusy&&<small className="wa-ai-muted">O vínculo registrado não comprova que a sessão está online. Verifique a conexão para confirmar.</small>}
    </section>
    <section className="panel wa-ai-performance">
      <div className="wa-ai-section-heading"><div><h3>Desempenho da IA</h3><p>Veja quantos clientes a atendente ajudou no período.</p></div><div className="wa-ai-period"><select aria-label="Período dos indicadores" value={days} onChange={e=>setDays(Number(e.target.value))}><option value={1}>Hoje</option><option value={7}>7 dias</option><option value={30}>30 dias</option><option value={0}>Todo o histórico</option></select><button type="button" className="btn btn-outline btn-sm" aria-label="Atualizar indicadores" disabled={loading} onClick={()=>setRefresh(x=>x+1)}><RefreshCw size={16} className={loading?'spin':''}/></button></div></div>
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
    {data&&!error&&<>
      <section className="panel">
        <div className="wa-ai-section-heading"><div><h3><TrendingUp size={19}/> Oportunidades para hoje</h3><p>Informações calculadas a partir da agenda e dos consentimentos.</p></div></div>
        <div className="wa-ai-metrics">
          <article><div>Horários disponíveis<CalendarClock size={18}/></div><strong>{num(data.free_today)}</strong><small>Inícios de 30 em 30 min para serviços ativos</small></article>
          <article><div>Clientes há 15 dias sem visita<Users size={18}/></div><strong>{num(data.inactive_customers)}</strong><small>CRM · não equivale a autorização de envio</small></article>
          <article><div>Na lista de espera<Clock3 size={18}/></div><strong>{num(data.waitlist?.waiting)}</strong><small>{data.waitlist?.enabled?'Lista ativada':'Lista desativada'}</small></article>
          <article><div>Retornos autorizados<CheckCircle2 size={18}/></div><strong>{num(data.return_suggestion_count)}</strong><small>Dentro da janela de envio automático</small></article>
        </div>
        <div className="wa-ai-notice"><CalendarClock size={17}/><span>{data.free_today>0?'Ainda há horários para oferecer pelo link da barbearia.':'Nenhum início de horário disponível para hoje.'} {data.waitlist?.waiting?'Existem clientes esperando uma vaga compatível.':''} {data.plan_valid?'':'Plano vencido ou inativo: lembretes de retorno pausados.'}</span></div>
      </section>
      <section className="panel">
        <div className="wa-ai-section-heading"><div><h3><Wallet size={19}/> Resultados da repescagem</h3><p>Valores líquidos dos serviços, sem assinaturas ou descontos duplicados.</p></div></div>
        <div className="wa-ai-metrics">
          <article><div>Vagas recuperadas<CalendarClock size={18}/></div><strong>{num(data.waitlist?.recovered)}</strong><small>Lista de espera · últimos 30 dias</small></article>
          <article><div>Faturamento recuperado<Wallet size={18}/></div><strong className="wa-ai-money">{data.waitlist?currency(data.waitlist.revenue):'—'}</strong><small>Lista de espera · últimos 30 dias</small></article>
          <article><div>Clientes que voltaram<Users size={18}/></div><strong>{num(data.return_clients)}</strong><small>Após lembrete aceito no período selecionado</small></article>
          <article><div>Faturamento observado<Wallet size={18}/></div><strong className="wa-ai-money">{currency(data.return_revenue_observed)}</strong><small>Após lembrete; não comprova causalidade</small></article>
        </div>
      </section>
      <section className="panel">
        <div className="wa-ai-section-heading"><div><h3><Clock3 size={19}/> Histórico de atividades</h3><p>Últimos 25 registros do período, sem expor mensagens ou números.</p></div></div>
        {data.activity.length?<div className="wa-ai-return-list">{data.activity.map((event,i)=><article key={event.at+'-'+i}><div className="wa-ai-person-icon"><Clock3 size={16}/></div><div><strong>{event.label}</strong><small>{dateTime(event.at)}</small></div></article>)}</div>:<p className="wa-ai-empty">Nenhuma atividade registrada neste período.</p>}
      </section>
    </>}
    {data&&!error&&<section className="panel wa-ai-returns">
      <div className="wa-ai-section-heading"><div><h3><CalendarClock size={19}/> Sugestões de repescagem</h3><p>Novos lembretes autorizados após 15 dias.</p></div><span className="wa-ai-count">{num(data.return_suggestion_count)} sugestões</span></div>
      <div className="wa-ai-notice"><Clock3 size={17}/><span>{num(data.inactive_customers)} cliente(s) no CRM sem visita há 15 dias ou mais. A lista inclui somente consentimentos válidos na janela de envio. O cron existente envia um único lembrete; autorizações anteriores mantêm os 30 dias.</span></div>
      {data.return_suggestions.length?<div className="wa-ai-return-list">{data.return_suggestions.map(item=><article key={item.id}><div className="wa-ai-person-icon"><Users size={17}/></div><div><strong>{item.name}</strong><small>Última visita há {item.days} dias</small></div><span>{item.state==='waiting'?'Aguardando lembrete':item.state==='failed'?'Falha no envio':'Envio não confirmado'}</span></article>)}</div>:<p className="wa-ai-empty">Nenhum lembrete autorizado pendente para sugerir no momento.</p>}
      {data.return_suggestion_count>data.return_suggestions.length&&<small className="wa-ai-muted">Exibindo as {data.return_suggestions.length} oportunidades mais antigas.</small>}
      <p className="wa-ai-muted">Sugestão: convide o cliente a reservar um novo horário pelo link da barbearia, quando houver autorização. Verifique o estado do lembrete antes de entrar em contato.</p>
    </section>}
  </div>
}
