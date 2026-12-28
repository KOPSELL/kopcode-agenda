import MonthlyTrend from './MonthlyTrend'
import {useEffect,useRef,useState} from 'react'
import type {FormEvent} from 'react'
import {ChevronLeft,ChevronRight,Plus,Download,Pencil,Trash2,X,Wallet,ArrowDownRight,ArrowUpRight,Users} from 'lucide-react'
import {supabase} from './lib/supabase'
import {summarize,parseAmount,cents,monthDate} from './financeModel'
import type {Expense,Person,Ledger,Line} from './financeModel'
import './finance.css'

type Item={id:string;name:string}
type Props={shop:string;month:string;change:(m:string)=>void;today:string;paid:boolean;people:Person[];services:Item[];products:Item[];upgrade:()=>void;commission:(b:Person,v:string)=>Promise<void>}
const categories=['Geral','Aluguel','Energia','Água','Internet','Materiais','Limpeza','Manutenção','Salários','Marketing','Taxas de cartão','Impostos','Sistemas','Transporte','Outros']
const brl=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'})
const fmt=(v:number)=>brl.format(v/100)
const day=(d:string)=>d.split('-').reverse().join('/')
const tone=(v:number)=>v<0?'fn-loss':'fn-gain'
function Items({rows,product=false,paid}:{rows:Line[];product?:boolean;paid:boolean}){
 return <article className="fn-box"><h3>{product?'Produtos vendidos':'Serviços realizados'}</h3>
 {rows.length?<div className="fn-scroll"><table><thead><tr><th>{product?'Produto':'Serviço'}</th><th>Qtd.</th><th>Receita</th>{paid&&<><th>{product?'Custo':'Comissão'}</th><th>Gastos diretos</th><th>Resultado</th></>}</tr></thead>
 <tbody>{rows.map(r=><tr key={r.id}><th>{r.name}{r.covered>0&&<small>{r.covered} por assinatura</small>}</th><td>{r.qty}</td><td>{fmt(r.revenue)}</td>{paid&&<><td>{fmt(r.cost)}</td><td>{fmt(r.extra)}</td><td className={tone(r.net)}>{fmt(r.net)}</td></>}</tr>)}</tbody></table></div>:<p>Sem lançamentos neste período.</p>}
 </article>
}

export default function Finance({shop,month,change,today,paid,people,services,products,upgrade,commission}:Props){
 const [data,set]=useState<Ledger|null>(null),[person,filter]=useState(''),[revision,reload]=useState(0)
 const [error,fail]=useState(''),[note,say]=useState(''),[busy,wait]=useState(false),[warning,warn]=useState('')
 const [editing,edit]=useState<Expense|null>(null),[deleting,remove]=useState(false),[count,repeat]=useState(1)
 const [query,search]=useState(''),[category,choose]=useState('')
 const [generation,next]=useState(0)
 const dialog=useRef<HTMLDialogElement>(null)
 const date=month===today.slice(0,7)?today:month+'-01'
 const names=new Map([...services,...products,...people].map(x=>[x.id,x.name] as const))
 useEffect(()=>{
  let live=true
  fail('')
  async function load(){
   try{
    const {data:result,error}=await supabase.rpc('ak_financial_month',{p_shop:shop,p_month:month+'-01'})
    if(error||!result)throw Error()
    if(live)set(result)
   }catch{if(live){set(null);fail('Não foi possível carregar este mês. Confira a conexão e tente novamente.')}}
  }
  void load()
  return ()=>{live=false}
 },[shop,month,revision,people])
 function go(m:string){
  if(!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(m)||m===month)return
  set(null);say('');search('');choose('');change(m)
 }
 function open(e:Expense|null=null,del=false){
  next(n=>n+1);edit(e);remove(del);warn('');repeat(1)
  dialog.current?.showModal()
 }
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(!paid||busy)return
  const f=new FormData(event.currentTarget)
  const field=(name:string)=>String(f.get(name)||'').trim()
  const amount=parseAmount(field('amount')),target=field('item'),expense_date=field('date')
  if(!deleting&&(!amount||!field('description')||!expense_date))return warn('Confira a descrição, categoria, valor e data.')
  const values={description:field('description'),category:field('category')||'Geral',amount:amount/100,expense_date,
   barber_id:field('barber')||null,service_id:target.startsWith('s:')?target.slice(2):null,product_id:target.startsWith('p:')?target.slice(2):null}
  wait(true);warn('')
  try{
   const table=supabase.from('shop_expenses')
   const result=editing?await (deleting?table.delete():table.update(values)).eq('barbershop_id',shop).eq('id',editing.id).eq('amount',editing.amount).eq('expense_date',editing.expense_date).select('id'):
    await table.insert(Array.from({length:count},(_,i)=>({...values,barbershop_id:shop,expense_date:monthDate(expense_date,i)}))).select('id')
   if(result.error||!result.data?.length)throw Error()
   dialog.current?.close()
   if(!deleting){go(expense_date.slice(0,7));filter(values.barber_id||'')}
   choose('');search('');say(deleting?'Despesa excluída.':count>1?count+' despesas registradas, uma por mês.':'Despesa salva.')
   reload(n=>n+1)
  }catch{warn('Não foi possível confirmar a alteração. Atualize o mês e confira os lançamentos antes de tentar de novo.')}
  finally{wait(false)}
 }
 const report=data?summarize(data,person,names):null
 const team=data&&paid?people.map(p=>({...p,result:summarize(data,p.id,names)})):[]
 const shown=report?.ledger.filter(e=>(!category||e.category===category)&&e.description.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))||[]
 const who=(id:string|null)=>id?names.get(id)||'Profissional':'Barbearia'
 const linked=(e:Expense)=>names.get(e.service_id||e.product_id||'')||''
 function download(){
  if(!report)return
  const num=(n:number)=>(n/100).toFixed(2).replace('.',',')
  const rows=[['Mês',month,who(person)],['Faturamento',num(report.revenue)],['Assinaturas',num(report.plans)],['Comissões',num(report.fees)],['Custo dos produtos',num(report.cost)],['Despesas',num(report.expenses)],['Resultado',num(report.net)],[],
   ['Tipo','Nome','Quantidade','Receita','Comissão ou custo','Despesas vinculadas','Resultado'],
   ...[report.services,report.products].flatMap((list,index)=>list.map(r=>[index?'Produto':'Serviço',r.name,r.qty,num(r.revenue),num(r.cost),num(r.extra),num(r.net)])),[],
   ['Profissional','Serviços','Produtos','Comissões','Custo dos produtos','Despesas diretas','Resultado'],
   ...team.filter(p=>!person||person===p.id).map(({name,result:r})=>[name,num(r.work),num(r.sales),num(r.fees),num(r.cost),num(r.expenses),num(r.net)]),[],
   ['Data','Despesa','Categoria','Responsável','Item','Valor'],...report.ledger.map(e=>[day(e.expense_date),e.description,e.category,who(e.barber_id),linked(e),num(cents(e.amount))])]
  const csv=rows.map(row=>row.map(v=>{
   const s=String(v)
   return '"'+(/^\s*[=+@-]/.test(s)&&!/^-[0-9]+,\d{2}$/.test(s)?"'":'')+s.replace(/"/g,'""')+'"'
  }).join(';')).join('\r\n')
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));link.download='financeiro-'+month+'.csv';link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
 }
 return <section className="fn content-section">
 <header className="fn-head"><div><span className="eyebrow">FINANCEIRO</span><h2>Faturamento e resultado</h2></div>
 {paid&&<div className="fn-tools"><button className="btn btn-outline" disabled={!data} onClick={download}><Download size={16}/> CSV</button><button className="btn btn-primary" onClick={()=>open()}><Plus size={16}/> Nova despesa</button></div>}</header>
 <div className="fn-tools fn-filters"><div className="fn-tools"><button aria-label="Mês anterior" onClick={()=>go(monthDate(month+'-01',-1).slice(0,7))}><ChevronLeft/></button><input aria-label="Mês do relatório" type="month" value={month} onChange={e=>go(e.target.value)}/><button aria-label="Próximo mês" onClick={()=>go(monthDate(month+'-01',1).slice(0,7))}><ChevronRight/></button></div>
 {paid&&<select aria-label="Filtrar por profissional" value={person} onChange={e=>{filter(e.target.value);choose('');search('')}}><option value="">Toda a barbearia</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}{!p.active?' (inativo)':''}</option>)}</select>}
 <button className="btn btn-outline" onClick={()=>{set(null);reload(v=>v+1)}}>Atualizar</button></div>
 {note&&<p role="status">{note}</p>}
 {error?<p role="alert">{error}</p>:!data||!report?<p role="status">Calculando o mês…</p>:<>
 <div className="fn-metrics">
 <article className="fn-box"><ArrowUpRight/><span>Faturamento</span><strong>{fmt(report.revenue)}</strong><small>{report.visits} atendimentos · {report.units} produtos</small></article>
 {paid&&<><article className="fn-box"><ArrowDownRight/><span>Total de gastos</span><strong>{fmt(report.out)}</strong><small>Comissões, custos e despesas</small></article>
 <article className="fn-box fn-result"><Wallet/><span>{person?'Resultado direto':report.net<0?'Prejuízo estimado':'Lucro estimado'}</span><strong className={tone(report.net)}>{fmt(report.net)}</strong><small>{report.revenue?'Margem de '+(100*report.net/report.revenue).toFixed(1).replace('.',',')+'%':'Sem receita no período'}</small></article></>}
 </div>
 <MonthlyTrend key={[shop,month,person,revision,report.revenue,report.out,report.visits].join(':')} shop={shop} end={month} person={person} paid={paid} go={go}/>
 {person&&<p>Somente serviços, vendas e despesas de {who(person)}. As assinaturas e os custos gerais ficam no total da barbearia.</p>}
 <div className="fn-grid"><article className="fn-box"><h3>Receitas do mês</h3>
 {([['Serviços após descontos',report.work],['Produtos',report.sales],...(!person?[[data.plans.qty+' assinaturas',report.plans]]:[])] as [string,number][]).map(([label,value])=><div key={label} className="fn-bar"><span>{label}</span><b>{fmt(value)}</b><i><em style={{width:(100*value/Math.max(report.revenue,1))+'%'}}/></i></div>)}
 <p>Descontos já aplicados · {fmt(report.discount)}</p>
 <p>{report.covered} atendimentos de assinatura. A mensalidade entra uma vez, na ativação.</p></article>
 {paid?<article className="fn-box"><h3>Como chegamos ao resultado</h3>
 {([['Faturamento',report.revenue],['Comissões dos serviços',-report.fees],['Custo dos produtos vendidos',-report.cost],['Despesas lançadas',-report.expenses],['Resultado',report.net]] as [string,number][]).map(([label,value])=><div className="fn-line" key={label}><span>{label}</span><b>{fmt(value||0)}</b></div>)}
 {report.zeroCost>0&&<p role="status">{report.zeroCost} unidade(s) vendidas com custo zero. Confira o custo no estoque.</p>}</article>:<article className="fn-box"><h3>Controle de gastos e lucro</h3><p>Despesas, comissões e resultados por profissional estão disponíveis a partir do Intermediário.</p><button className="btn btn-outline" onClick={upgrade}>Conhecer Intermediário</button></article>}</div>
 {paid&&<article className="fn-box"><h3><Users size={18}/> Equipe e comissões</h3><p>Selecione um nome para ver o detalhamento. A comissão usa o percentual atual sobre serviços após descontos. Alterar esse percentual também muda estimativas de meses anteriores.</p>
 <div className="fn-scroll"><table><thead><tr><th>Profissional</th><th>Atend.</th><th>Serviços</th><th>Comissão</th><th>Produtos</th><th>Custo</th><th>Despesas</th><th>Resultado direto</th></tr></thead><tbody>
 {team.map(({result:r,...p})=><tr key={p.id} className={person===p.id?'fn-picked':''}><th><button onClick={()=>{filter(person===p.id?'':p.id);choose('');search('')}} aria-pressed={person===p.id}>{p.name}</button></th><td>{r.visits}</td><td>{fmt(r.work)}</td><td>{fmt(r.fees)}<small>{p.commission_percent||0}%</small></td><td>{fmt(r.sales)}</td><td>{fmt(r.cost)}</td><td>{fmt(r.expenses)}</td><td className={tone(r.net)}>{fmt(r.net)}</td></tr>)}
 </tbody></table></div>
 <details><summary>Ajustar percentuais</summary><div className="fn-tools">{people.map(p=><label key={p.id}>{p.name} (%)<input type="number" min="0" max="100" step="0.5" defaultValue={p.commission_percent||0} onBlur={e=>{if(e.target.value&&e.target.validity.valid&&Number(e.target.value)!==Number(p.commission_percent||0))void commission(p,e.target.value)}}/></label>)}</div></details></article>}
 {paid&&<p>O resultado de cada item desconta a comissão ou o custo da mercadoria e as despesas vinculadas ao item. Gastos gerais entram apenas no resultado da barbearia.</p>}
 <Items rows={report.services} paid={paid}/><Items rows={report.products} paid={paid} product/>
 {paid&&<div className="fn-grid fn-bottom"><article className="fn-box"><h3>Gastos por categoria</h3>
 {report.categories.map(c=><div key={c.id} className="fn-bar"><span>{c.name}</span><b>{fmt(c.revenue)}</b><i><em style={{width:(100*c.revenue/report.expenses)+'%'}}/></i></div>)}
 {!report.categories.length&&<p>As categorias aparecem ao lançar a primeira despesa.</p>}</article>
 <article className="fn-box"><div className="fn-head"><h3>Despesas do mês</h3><button className="btn btn-outline" onClick={()=>open()}>+ Lançar</button></div>
 <div className="fn-tools"><input type="search" placeholder="Buscar despesa" aria-label="Buscar despesa" value={query} onChange={e=>search(e.target.value)}/><select aria-label="Categoria da despesa" value={category} onChange={e=>choose(e.target.value)}><option value="">Todas as categorias</option>{report.categories.map(c=><option key={c.id}>{c.name}</option>)}</select></div>
 <p>{shown.length} lançamentos · {fmt(shown.reduce((sum,e)=>sum+cents(e.amount),0))}</p>
 <div className="fn-list">{shown.map(e=><div className="fn-line" key={e.id}><div><b>{e.description}</b><small>{day(e.expense_date)} · {e.category} · {who(e.barber_id)} {linked(e)}</small></div><b>{fmt(cents(e.amount))}</b>
 <button aria-label={'Editar '+e.description} onClick={()=>open(e)}><Pencil size={16}/></button><button aria-label={'Excluir '+e.description} onClick={()=>open(e,true)}><Trash2 size={16}/></button></div>)}</div></article></div>}
 <details className="fn-box"><summary>Histórico de vendas de produtos</summary>{data.sales.filter(s=>!person||s.barber===person).map(s=><div key={s.id} className="fn-line"><span>{s.qty} × {s.name}<small>{day(s.day)} · {who(s.barber)}</small></span><b>{fmt(cents(s.revenue))}</b></div>)}{!report.units&&<p>Sem vendas neste mês.</p>}</details>
 </>}
 {paid&&<dialog ref={dialog} aria-labelledby="expense-title" onCancel={e=>{if(busy)e.preventDefault()}} onClose={()=>{edit(null);remove(false);repeat(1)}}>
 <form key={generation} onSubmit={save}>
 <div className="fn-head"><h3 id="expense-title">{deleting?'Excluir despesa?':editing?'Editar despesa':'Nova despesa'}</h3><button type="button" disabled={busy} aria-label="Fechar" onClick={()=>dialog.current?.close()}><X size={18}/></button></div>
 {deleting&&editing?<p>{editing.description} · {day(editing.expense_date)} · {fmt(cents(editing.amount))}. Apenas este lançamento será excluído.</p>:<>
 <label>Descrição<input name="description" maxLength={150} placeholder="Ex. Aluguel da sala" required defaultValue={editing?.description}/></label>
 <div className="fn-pair"><label>Valor em reais<input name="amount" inputMode="decimal" placeholder="0,00" required defaultValue={editing?Number(editing.amount).toFixed(2).replace('.',','):''}/></label>
 <label>Data<input type="date" name="date" required min="1900-01-01" max="9998-12-31" defaultValue={editing?.expense_date||date}/></label></div>
 <label>Categoria<input list="fn-cats" name="category" maxLength={60} placeholder="Geral · escolha ou digite" defaultValue={editing?.category||''} onFocus={e=>e.currentTarget.select()}/></label><datalist id="fn-cats">{categories.map(c=><option key={c} value={c}/>)}</datalist>
 {!editing&&<label>Repetir mensalmente<select value={count} onChange={e=>repeat(Number(e.target.value))}>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i?i+1+' meses no total':'Somente neste mês'}</option>)}</select></label>}
 {count>1&&<p>Serão lançadas {count} despesas de mesmo valor, incluindo este mês. O resultado de cada mês já incluirá a despesa. Você pode editar cada lançamento separadamente.</p>}
 <label>De quem é o gasto?<select name="barber" defaultValue={editing?editing.barber_id||'':person}><option value="">Barbearia inteira</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label>Vincular a um item (opcional)<select name="item" defaultValue={editing?.service_id?'s:'+editing.service_id:editing?.product_id?'p:'+editing.product_id:''}><option value="">Despesa geral</option><optgroup label="Serviços">{services.map(s=><option key={s.id} value={'s:'+s.id}>{s.name}</option>)}</optgroup><optgroup label="Produtos">{products.map(p=><option key={p.id} value={'p:'+p.id}>{p.name}</option>)}</optgroup></select></label>
 <p>Comissões e custo dos produtos vendidos já são descontados automaticamente. Evite lançar esses valores novamente.</p></>}
 {warning&&<p role="alert">{warning}</p>}
 <button disabled={busy} className="btn btn-primary">{busy?'Salvando…':deleting?'Confirmar exclusão':count>1?'Lançar '+count+' despesas':'Salvar despesa'}</button>
 </form></dialog>}
 </section>
}
