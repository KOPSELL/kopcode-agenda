import { useCallback, useEffect, useState } from 'react'
import { Clock3, CircleAlert, CircleCheck, CircleX } from 'lucide-react'
import { supabase } from './lib/supabase'
import './live-availability.css'

type LiveStatus = { state: 'online'|'limited'|'closed'|'full'; remaining: number; label: string }
export default function LiveAvailability({slug,compact=false}:{slug:string;compact?:boolean}){
  const [status,setStatus] = useState<LiveStatus|null>(null)
  const [unavailable,setUnavailable] = useState(false)
  const refresh=useCallback(async()=>{
    if(!slug)return
    const {data,error}=await supabase.rpc('agenda_public_availability',{p_slug:slug})
    if(error){setUnavailable(true);return}
    const result=data as LiveStatus|null
    if(!result||!['online','limited','closed','full'].includes(result.state)){setUnavailable(true);return}
    setStatus(result);setUnavailable(false)
  },[slug])
  useEffect(()=>{
    setStatus(null);setUnavailable(false)
    void refresh()
    const interval=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh()},30000)
    const onFocus=()=>{void refresh()}
    const onVisible=()=>{if(document.visibilityState==='visible')void refresh()}
    window.addEventListener('focus',onFocus)
    document.addEventListener('visibilitychange',onVisible)
    return()=>{window.clearInterval(interval);window.removeEventListener('focus',onFocus);document.removeEventListener('visibilitychange',onVisible)}
  },[refresh])
  const tone=status?.state==='online'?'online':status?.state==='limited'?'limited':status?'offline':'unknown'
  return <div className={'live-availability live-availability-'+tone+(compact?' live-availability-compact':'')} role="status" aria-live="polite">
    {tone==='online'?<CircleCheck size={16}/>:tone==='limited'?<CircleAlert size={16}/>:tone==='offline'?<CircleX size={16}/>:<Clock3 size={16}/>}
    <span>{unavailable?'Status indisponível':status?.label||'Consultando disponibilidade...'}</span>
    {status&&(status.state==='online'||status.state==='limited')&&<small>{status.remaining} horário{status.remaining!==1?'s':''} disponível{status.remaining!==1?'is':''} hoje</small>}
  </div>
}
