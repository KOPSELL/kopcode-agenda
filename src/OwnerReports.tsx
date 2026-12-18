import {useEffect,useState} from 'react'
import {supabase} from './lib/supabase'

export function OwnerReports({shop}:{shop:string}){
 const [data,set]=useState<any>(null),[busy,wait]=useState(false),[msg,say]=useState('')
 const [phone,number]=useState(''),[code,pin]=useState('')
 async function run(action:string){
  wait(true);say('')
  try{
   const {data:r,error}=await supabase.functions.invoke('owner-reports',{body:{shop,action,phone,code,at_time:data?.at_time,weekday:data?.weekday,daily:data?.daily,weekly:data?.weekly,monthly:data?.monthly}})
   if(error||!r)throw Error()
   if(r.error)return say(r.error)
   set({at_time:'08:00',weekday:1,...r});number(r.phone||r.suggestedPhone||'');pin('');say(r.message)
  }catch{say('Falha na conexão. Tente novamente.')}finally{wait(false)}
 }
 useEffect(()=>{void run('read')},[shop])
 if(data?.denied||(!data&&!msg))return null
 return <details className="panel" style={{marginBottom:18}}>
 <summary style={{cursor:'pointer',fontWeight:700}}>Relatórios por WhatsApp</summary>
 <fieldset disabled={busy} style={{border:0,padding:'16px 0',display:'grid',gap:14,minWidth:0}}>
 <p>No primeiro cadastro, o BOT envia automaticamente o resumo do dia anterior às 08h de Brasília após a confirmação do WhatsApp. Para desativar, desmarque Diário e salve. Ao solicitar outro código, os envios ficam pausados.</p>
 {!data?.phone&&data?.suggestedPhone&&<p>Usamos o telefone cadastrado na barbearia. Se mais pessoas acessam esse WhatsApp, troque por um número privado antes de confirmar.</p>}
 <label>WhatsApp do proprietário<input type="tel" placeholder="DDD e número" value={phone} onChange={e=>number(e.target.value)}/></label>
 {(!data?.verified||phone!==data.phone)?<>
 <button type="button" className="primary-button" onClick={()=>run('code')}>Receber código pelo WhatsApp</button>
 {data?.phone&&phone===data.phone&&!data.verified&&<><label>Código de 6 dígitos<input inputMode="numeric" maxLength={6} value={code} onChange={e=>pin(e.target.value)}/></label>
 <button type="button" onClick={()=>run('verify')}>Confirmar número</button></>}
 </>:<>
 <strong>WhatsApp confirmado</strong>
 {Object.entries({daily:'Diário • dia anterior',weekly:'Semanal • últimos 7 dias completos',monthly:'Mensal • mês anterior, no dia 1'}).map(([k,v])=><label key={k} style={{display:'flex',alignItems:'center',gap:10}}><input style={{width:18,height:18}} type="checkbox" checked={!!data[k]} onChange={e=>set({...data,[k]:e.target.checked})}/>{v}</label>)}
 {data.weekly&&<label>Dia de envio<select value={data.weekday} onChange={e=>set({...data,weekday:+e.target.value})}>{['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'].map((d,i)=><option value={i} key={d}>{d}</option>)}</select></label>}
 <label>Horário de Brasília<input type="time" value={data.at_time} onChange={e=>set({...data,at_time:e.target.value})}/></label>
 <button type="button" className="primary-button" onClick={()=>run('save')}>Salvar preferências</button>
 <button type="button" onClick={()=>run('test')}>Enviar teste com os dados de hoje</button>
 </>}
 <div role="status">{busy?'Aguarde…':msg}</div>
 {data?.history?.length>0&&<><strong>Últimos envios</strong>{data.history.map((h:any)=><div key={h.created}>{new Date(h.created).toLocaleString('pt-BR')} · {h.kind} · {h.status}</div>)}</>}
 </fieldset></details>
}