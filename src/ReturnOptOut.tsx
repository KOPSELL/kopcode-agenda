import {useState} from 'react'
import {supabase} from './lib/supabase'
export default function ReturnOptOut(){
 const token=new URLSearchParams(window.location.hash.slice(1)).get('token')||''
 const valid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)
 const [status,setStatus]=useState<'idle'|'busy'|'done'|'error'>('idle')
 const stop=async()=>{
  setStatus('busy')
  try{
   const {data,error}=await supabase.rpc('agenda_return_stop',{p_code:token})
   setStatus(!error&&data===true?'done':'error')
  }catch{setStatus('error')}
 }
 return <main className="booking-page booking-light"><section className="booking-card booking-success">
  <h1>Lembretes de retorno</h1>
  {!valid?<p>Link inválido.</p>:status==='done'?<p role="status">Pronto! Você não receberá mais lembretes de retorno desta barbearia. Seus agendamentos e confirmações continuam normalmente.</p>:<>
   <p>Você pode parar de receber os convites para agendar novamente, sem afetar seus agendamentos.</p>
   {status==='error'&&<p role="alert">Não foi possível registrar sua preferência. Tente novamente.</p>}
   <button className="btn btn-primary btn-full" type="button" disabled={status==='busy'} onClick={()=>void stop()}>{status==='busy'?'Salvando...':'Parar de receber lembretes'}</button>
  </>}
 </section></main>
}
