import {createContext,useContext,useState,useEffect,type ReactNode} from 'react'
import {supabase} from './lib/supabase'
import './Rewards.css'

type Config={goal:number;prize:string;enabled:boolean;services:string[]}
type Reward={id:string;customer:string;prize:string;created:string}
type Data={config:Config|null;progress:Record<string,{stamp:number;state:string}>|null;prizes:Reward[]}
const initial:Config={goal:10,prize:'1 corte grátis',enabled:false,services:[]}
const Context=createContext<Data|null>(null)
export function Stamps({customer,points}:{customer:string;points:number}){
 const data=useContext(Context),progress=data?.progress?.[customer],goal=data?.config?.goal||10
 if(!data?.config?.enabled)return <small>{points} pontos históricos</small>
 const stamp=progress?.stamp||0
 return <><strong>{stamp}/{goal}</strong><small>ciclo atual</small>
 <div className="loyalty-track"><span style={{width:Math.min(100,100*stamp/goal)+'%'}}/></div>
 {progress&&<small>{({accepted:'Aviso aceito pelo WhatsApp',failed:'Falha no envio',invalid:'Confira o telefone',uncertain:'Envio sem confirmação',paused:'Aviso pausado'} as Record<string,string>)[progress.state]||'Envio pendente'}</small>}</>
}
export function Rewards({shop,services,customers,children}:{shop:string;services:{name:string;id:string;active:boolean}[];customers:{id:string;full_name:string;phone:string}[];children:ReactNode}){
 const [data,setData]=useState<Data|null>(null),[draft,set]=useState<Config>(initial),[busy,wait]=useState(false),[msg,say]=useState('')
 useEffect(()=>{
  let alive=true
  const load=async(first=false)=>{
   const {data:r,error}=await supabase.rpc('ak_reward_panel',{s:shop})
   if(!alive)return
   if(error){if(first)say('Não foi possível carregar a fidelidade.');return}
   setData(r);if(first)set(r.config||initial)
  }
  void load(true)
  const refresh=()=>void load()
  window.addEventListener('focus',refresh)
  return ()=>{alive=false;window.removeEventListener('focus',refresh)}
 },[shop])
 async function save(id?:string){
  if(id&&!confirm('O cliente já recebeu este prêmio? A entrega será registrada.'))return
  wait(true);say('')
  try{
   const {data:r,error}=await supabase.rpc('ak_reward_panel',{s:shop,...(id?{redeem:id}:{settings:{...draft,prize:draft.prize.trim()}})})
   if(error)throw error
   setData(r);if(!id)set(r.config)
   say(id?'Entrega registrada.':r.config.enabled?'Programa ativado e salvo.':'Programa pausado. Os saldos foram mantidos.')
  }catch{say('Não foi possível salvar. Atualize a página e confira os dados.')}finally{wait(false)}
 }
 const eligible=services.filter(x=>x.active||draft.services.includes(x.id))
 return <Context.Provider value={data}>
 <section className="panel ak-reward">
 <div className="ak-reward-head"><h3>Programa de fidelidade</h3><b>{data?.config?.enabled?'Ativo':'Desativado'}</b></div>
 <p>Cada atendimento elegível concluído vale um ponto. A contagem começa na ativação e usa o telefone do cliente. Reservas, faltas e cancelamentos não contam.</p>
 <form onSubmit={e=>{e.preventDefault();void save()}}>
 <label className="ak-check"><input type="checkbox" checked={draft.enabled} onChange={e=>set({...draft,enabled:e.target.checked})}/>Ativar prêmios e avisos pelo WhatsApp</label>
 {draft.enabled&&<>
 <div className="ak-award-fields"><label>Meta de cortes<input type="number" required min="2" max="100" value={draft.goal||''} onChange={e=>set({...draft,goal:Number(e.target.value)})}/></label>
 <label>Prêmio<input maxLength={100} required value={draft.prize} placeholder="Ex. Uma pomada modeladora" onChange={e=>set({...draft,prize:e.target.value})}/></label></div>
 <details><summary>Serviços que pontuam · {draft.services.length||'Todos'}</summary>
 <p>Sem seleção, todos os serviços contam. Marque apenas os cortes que deseja incluir.</p>
 {eligible.map(x=><label key={x.id} className="ak-check"><input type="checkbox" checked={draft.services.includes(x.id)} onChange={e=>set({...draft,services:e.target.checked?[...draft.services,x.id]:draft.services.filter(i=>i!==x.id)})}/>{x.name}</label>)}</details>
 <div className="ak-sample"><b>Exemplo após o primeiro corte</b><p>Obrigado pela visita! Seu atendimento foi concluído.</p>
 <p>⭐ Fidelidade · 1/{draft.goal} — {draft.goal===2?'Falta 1 corte':'Faltam '+Math.max(0,draft.goal-1)+' cortes'} para o seu prêmio de fidelidade: {draft.prize}.</p></div>
 <p>Ao completar a meta, o cliente recebe o aviso de prêmio pelo WhatsApp da barbearia. O ciclo seguinte começa do zero. Mantenha o WhatsApp conectado. Mudanças de meta e prêmio valem a partir do próximo corte, sem retirar prêmios já conquistados.</p>
 </>}
 <button className="btn btn-primary" disabled={busy||!data||!draft.prize.trim()||draft.goal<2||draft.goal>100}>Salvar fidelidade</button>
 </form>
 <div role="status">{msg}</div>
 {data&&data.prizes.length>0&&<><h3>Prêmios para entregar · {data.prizes.length}</h3>
 {data.prizes.map(p=>{const c=customers.find(x=>x.id===p.customer);return <div className="ak-handoff" key={p.id}><div><strong>{c?.full_name||'Cliente'}</strong> · {c?.phone}<p>{p.prize} · {new Date(p.created).toLocaleDateString('pt-BR')}</p></div><button className="btn btn-outline" disabled={busy} onClick={()=>save(p.id)}>Registrar entrega</button></div>})}</>}
 </section>{children}</Context.Provider>
}