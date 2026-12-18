import {useEffect,useState,useRef} from 'react'
import {supabase} from './lib/supabase'

export function OwnerReports({shop,settings}:{shop:string;settings:boolean}){
 const [data,set]=useState<any>(null),[busy,wait]=useState(false),[msg,say]=useState('')
 const [phone,number]=useState(''),[code,pin]=useState('')
 const modal=useRef<HTMLDialogElement>(null)
 const prompt=data?.showPrompt===true && !data.verified
 useEffect(()=>{
  const el=modal.current
  if(prompt&&el&&!el.open)el.showModal()
  return ()=>el?.close()
 },[prompt])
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
 if(!prompt&&!settings)return null
 const form=<fieldset disabled={busy} style={{border:0,padding:'16px 0',display:'grid',gap:14,minWidth:0}}>
 {!prompt&&<p>No primeiro cadastro, o BOT envia automaticamente o resumo do dia anterior às 08h de Brasília após a confirmação do WhatsApp. Para desativar, desmarque Diário e salve. Ao solicitar outro código, os envios ficam pausados.</p>}
 {!prompt&&!data?.phone&&data?.suggestedPhone&&<p>Usamos o telefone cadastrado na barbearia. Se mais pessoas acessam esse WhatsApp, troque por um número privado antes de confirmar.</p>}
 <label>WhatsApp do proprietário<input type="tel" placeholder="DDD e número" value={phone} onChange={e=>number(e.target.value)}/></label>
 {(!data?.verified||phone!==data.phone)?<>
 <button type="button" className="primary-button" onClick={()=>run('code')}>{data?.phone===phone&&!data?.verified?"Reenviar código":"Receber código pelo WhatsApp"}</button>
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
 {prompt&&<button type="button" onClick={()=>run("dismiss")} style={{padding:12,background:"transparent",color:"inherit",border:"1px solid #9997",borderRadius:12,cursor:"pointer"}}>Não, obrigado</button>}
 {!prompt&&data?.history?.length>0&&<><strong>Últimos envios</strong>{data.history.map((h:any)=><div key={h.created}>{new Date(h.created).toLocaleString('pt-BR')} · {h.kind} · {h.status}</div>)}</>}
 </fieldset>
 if(prompt)return <dialog ref={modal} aria-labelledby="report-title" style={{width:'min(440px,92vw)',maxHeight:'90dvh',overflowY:'auto',margin:'auto',padding:'24px',background:'#fff',color:'#17253b',border:0,borderRadius:20,boxShadow:'0 20px 100px #0004'}}>
 <style>{'dialog[aria-labelledby="report-title"]::backdrop{background:#071521aa}dialog[aria-labelledby="report-title"] input{display:block;width:100%;padding:12px;margin-top:6px;border-radius:10px;border:1px solid #a9b5c3;color:#17253b;background:white}'}</style>
 <strong style={{color:'#087653'}}>AgendaKopcode · WhatsApp</strong>
 <h2 id="report-title" style={{fontSize:23,lineHeight:1.2,margin:'12px 0'}}>Quer receber relatórios diários dos atendimentos pelo WhatsApp?</h2>
 <p style={{lineHeight:1.5}}>Confirme o número da barbearia ou use um WhatsApp privado. O resumo inclui valores financeiros e chega às 08h, no horário de Brasília.</p>
 {form}
 <small>Você pode mudar sua escolha em Gestão financeira → Relatórios por WhatsApp.</small>
 </dialog>
 return <details className="panel" style={{marginBottom:18}}>
 <summary style={{cursor:'pointer',fontWeight:700}}>Relatórios por WhatsApp</summary>
 {form}</details>
}