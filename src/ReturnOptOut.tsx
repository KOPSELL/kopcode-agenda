import { useState } from 'react'
import { supabase } from './lib/supabase'
import './recover-password.css'

export default function ReturnOptOut(){
 const [token]=useState(()=>new URLSearchParams(window.location.hash.slice(1)).get('token')||'')
 const [state,setState]=useState<'idle'|'busy'|'done'|'error'>('idle')
 const valid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)
 async function cancel(){
  if(!valid||state==='busy'||state==='done')return
  setState('busy')
  try{
   const result=await supabase.rpc('agenda_return_optout',{p_token:token})
   if(result.error||result.data!==true)throw Error()
   window.history.replaceState(null,'','/cancelar-lembretes');setState('done')
  }catch{setState('error')}
 }
 return <main className="recover-page"><section className="recover-card"><h1>Cancelar lembretes</h1>
 {state==='done'?<p role="status">Você não receberá novos lembretes de retorno desta barbearia. Seus agendamentos continuam válidos.</p>:valid?<><p>Deseja deixar de receber lembretes de retorno pelo WhatsApp desta barbearia? Isso não cancela os seus agendamentos.</p><button className="btn btn-primary" disabled={state==='busy'} onClick={()=>void cancel()}>{state==='busy'?'Cancelando…':'Confirmar descadastro'}</button>{state==='error'&&<p role="alert">Não foi possível cancelar. Confira o link e tente novamente.</p>}</>:<p>Link de descadastro inválido.</p>}
 </section></main>
}
