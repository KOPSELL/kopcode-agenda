import {useEffect,useState} from 'react'
import {supabase} from './lib/supabase'
import {label,peak,toMonth,change} from './trendModel'
import type {Month,Metric,RawMonth} from './trendModel'
import './monthly-trend.css'
const cash=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'})
const money=(amount:number)=>cash.format(amount/100)
const titles={revenue:'Faturamento',net:'Resultado',out:'Gastos',visits:'Atendimentos'}
function Chart({rows,metric,selected,pick}:{rows:Month[];metric:Metric;selected:Month;pick:(m:string)=>void}){
 const high=Math.max(0,...rows.map(r=>r[metric])),low=Math.min(0,...rows.map(r=>r[metric]))
 const scale=100/(high-low||1),base=-low*scale
 const value=(r:Month)=>metric==='visits'?String(r.visits):money(r[metric])
 return <div className="mt-chart">
 <div className="mt-heading"><b>{titles[metric]}</b><span>{label(selected.month)} · {value(selected)}</span></div>
 <div className="mt-bars" role="group" aria-label={titles[metric]+' por mês'}>{rows.map(r=>{
  const v=r[metric],name=label(r.month)+' · '+value(r)
  return <button key={r.month} type="button" title={name} aria-label={name} aria-pressed={r.month===selected.month} onClick={()=>pick(r.month)}>
   <span><i style={{bottom:base+'%'}}/><em className={v<0||metric==='out'?'mt-neg':''} style={{bottom:(base+Math.min(0,v)*scale)+'%',height:Math.abs(v)*scale+'%',minHeight:v?2:0}}/></span>
   <small>{label(r.month).slice(0,3)}</small>
  </button>
 })}</div>
 </div>
}
export default function MonthlyTrend({shop,end,person,paid,go}:{shop:string;end:string;person:string;paid:boolean;go:(m:string)=>void}){
 const [months,set]=useState<Month[]>([]),[size,range]=useState(6),[selected,pick]=useState(end)
 const [metric,choose]=useState<Metric>('net'),[error,fail]=useState(false)
 useEffect(()=>{
  let live=true
  async function read(){
   try{
    const {data,error}=await supabase.rpc('ak_monthly_trend',{p_shop:shop,p_end:end+'-01',p_barber:person||null})
    if(error||!Array.isArray(data)||data.length!==12)throw Error()
    if(live)set(data.map((m:RawMonth)=>toMonth(m)))
   }catch{if(live)fail(true)}
  }
  void read()
  return ()=>{live=false}
 },[shop,end,person])
 if(error)return <p role="alert">Não foi possível comparar os meses. Use Atualizar para tentar novamente.</p>
 if(!months.length)return <p role="status">Comparando os meses…</p>
 const rows=months.slice(-size),current=rows.find(r=>r.month===selected)||rows[rows.length-1]
 const prev=months[months.indexOf(current)-1]
 const best=peak(rows,'revenue'),profit=peak(rows,'net'),volume=peak(rows,'visits')
 return <section className="fn-box mt-panel">
 <div className="fn-head"><div><h3>Comparativo mensal</h3><small>{label(rows[0].month)} a {label(end)} · {person?'Profissional selecionado':'Toda a barbearia'}</small></div>
 <div className="fn-tools">{[6,12].map(n=><button key={n} className="btn btn-outline btn-sm" aria-pressed={size===n} onClick={()=>{range(n);pick(end)}}>{n} meses</button>)}</div></div>
 <div className="mt-records">
 {([[best,'Maior faturamento','revenue'],...(paid?[[profit,'Melhor resultado','net']]:[]),[volume,'Mais atendimentos','visits']] as [Month|undefined,string,Metric][]).map(([winner,title,k])=>
 <button key={k} disabled={!winner||(!winner[k]&&k!=='net')} onClick={()=>winner&&pick(winner.month)}><small>{title}</small>{winner&&(winner[k]!==0||k==='net')?<><strong>{k==='visits'?winner.visits:money(winner[k])}</strong><span>{label(winner.month)}</span></>:<span>Sem movimento</span>}</button>)}
 </div>
 <div className="fn-head"><p>Toque em uma barra para consultar o mês.</p>{paid&&<select aria-label="Segundo gráfico" value={metric} onChange={e=>choose(e.target.value as Metric)}><option value="net">Resultado</option><option value="out">Gastos</option><option value="visits">Atendimentos</option></select>}</div>
 <div className="fn-grid"><Chart rows={rows} selected={current} pick={pick} metric="revenue"/><Chart rows={rows} selected={current} pick={pick} metric={paid?metric:'visits'}/></div>
 <div className="mt-summary" aria-live="polite">
 <div className="fn-head"><b>{label(current.month)} · {money(current.revenue)}</b>
 {prev&&<span>{change(current.revenue,prev.revenue)} em relação a {label(prev.month)}</span>}
 {current.month!==end&&<button className="btn btn-outline btn-sm" onClick={()=>go(current.month)}>Abrir este mês</button>}</div>
 <div className="mt-info"><span>Serviços <b>{money(current.work)}</b></span><span>Produtos <b>{money(current.sales)}</b></span>{!person&&<span>Assinaturas <b>{money(current.plans)}</b></span>}<span>Atendimentos <b>{current.visits}</b></span>{paid&&<><span>Gastos <b>{money(current.out)}</b></span><span>Resultado <b className={current.net<0?'fn-loss':'fn-gain'}>{money(current.net)}</b></span></>}</div></div>
 <small>O mês em andamento inclui os valores registrados até agora. Em caso de empate, mostramos o mês mais recente com movimento.</small>
 </section>
}
