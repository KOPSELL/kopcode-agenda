import {useEffect,useState} from 'react'
import {supabase} from './lib/supabase'
import {Moon,Sun,ChevronLeft,ChevronRight} from 'lucide-react'
import './agenda-panel.css'

export function PanelTheme({user}:{user:string}){
 const key='agenda.theme.'+user
 const [light,change]=useState(()=>localStorage.getItem(key)==='light')
 useEffect(()=>{
  document.documentElement.classList.toggle('ak-light',light)
  return ()=>document.documentElement.classList.remove('ak-light')
 },[light])
 return <button type="button" className="ak-theme" title={light?'Usar tema escuro':'Usar tema claro'} onClick={()=>{localStorage.setItem(key,light?'dark':'light');change(!light)}}>
 {light?<Moon size={16}/>:<Sun size={16}/>} {light?'Escuro':'Claro'}</button>
}
const br=(d:string)=>d.split('-').reverse().slice(0,2).join('/')
export function WeekBrief({shop}:{shop:string}){
 const [offset,move]=useState(0),[row,set]=useState<any>(null)
 useEffect(()=>{
  let active=true
  set(null)
  async function read(){
   const {data,error}=await supabase.rpc('agenda_brief',{s:shop,week_offset:offset})
   if(active)set(error?{error:true}:data)
  }
  void read()
  window.addEventListener('focus',read)
  return ()=>{active=false;window.removeEventListener('focus',read)}
 },[shop,offset])
 return <section className="ak-week" aria-label="Resumo semanal">
 <div className="ak-range"><b>{offset===0?'Esta semana':offset===-1?'Semana passada':'Resumo semanal'}</b>
 <div><button disabled={offset<=-52} onClick={()=>move(offset-1)} aria-label="Semana anterior"><ChevronLeft size={17}/></button>
 <button title="Voltar à semana atual" onClick={()=>move(0)}>{row?.start?br(row.start)+' – '+br(row.finish):'Hoje'}</button>
 <button disabled={offset===0} onClick={()=>move(offset+1)} aria-label="Próxima semana"><ChevronRight size={17}/></button></div></div>
 {!row?<p>Carregando…</p>:row.error?<p>Resumo indisponível.</p>:<>
 <div className="ak-numbers">
 <div>Faturamento<strong>{Number(row.revenue).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong></div>
 <div>Agendamentos<strong>{row.bookings}</strong></div>
 <div>Concluídos<strong>{row.completed}</strong></div>
 <div>A realizar<strong>{row.open}</strong></div>
 </div>
 <small>{row.cancelled} cancelados fora do total · {row.returns} convites de retorno aceitos pela API</small>
 {!offset&&(!row.linked||row.failed>0)&&<p className="ak-warn">{!row.linked?'WhatsApp sem conexão ativa.':'Falhas de confirmação nos últimos 7 dias: '+row.failed+'.'} Confira a conexão da barbearia para enviar mensagens aos clientes.</p>}
 </>}
 </section>
}