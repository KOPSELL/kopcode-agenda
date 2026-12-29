import { useEffect, useId, useState } from 'react'
import { CheckCircle2, Search, UserRound } from 'lucide-react'
import { supabase } from './lib/supabase'
import { nationalPhone } from './agendaGridModel'
import type { BookingCustomer } from './agendaGridModel'

export function CustomerNameSearch({ name, phone, selectedId, shopId, onName, onPhone, onSelect }: {
  name: string; phone: string; selectedId: string; shopId: string
  onName: (value: string) => void; onPhone: (value: string) => void; onSelect: (customer: BookingCustomer) => void
}) {
  const id = useId()
  const [focus, setFocus] = useState<'name'|'phone'|null>(null)
  const [cursor, setCursor] = useState(-1)
  const [remote, setRemote] = useState<{ key: string; rows: BookingCustomer[]; error: boolean }>({ key: '', rows: [], error: false })
  const [retry, setRetry] = useState(0)
  const normalized = nationalPhone(phone)
  const fullPhone = /^[1-9][0-9]{9,10}$/.test(normalized)
  // Exact phone results remain visible after leaving the input, including when
  // the barber fills the name first and moves directly to the service field.
  const searchPhone = focus === 'phone' || (focus === null && fullPhone)
  const query = searchPhone ? normalized : name.trim()
  const selected = Boolean(selectedId)
  const expanded = !selected && (searchPhone ? (focus==='phone'&&query.length>=4)||fullPhone : focus==='name'&&query.length>=2)
  const key = shopId+':'+query+':'+retry
  useEffect(() => {
    if (!shopId || !expanded) return
    let active = true
    const timeout = window.setTimeout(async () => {
      try {
        const { data, error } = await supabase.rpc('staff_search_booking_customers',{p_shop:shopId,p_query:query})
        if (active) setRemote({key,rows:error?[]:(data||[]) as BookingCustomer[],error:!!error})
      } catch { if(active) setRemote({key,rows:[],error:true}) }
    }, 180)
    return () => { active = false; window.clearTimeout(timeout) }
  }, [key, query, shopId, expanded])
  const matches = remote.key === key ? remote.rows.filter(c=>!searchPhone||!fullPhone||nationalPhone(c.phone)===normalized) : []
  const loading = expanded && remote.key!==key
  const failed = expanded && remote.key===key && remote.error
  const choose = (customer: BookingCustomer) => { onSelect(customer); setFocus(null); setCursor(-1) }
  const keyboard = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') { setFocus(null); setCursor(-1); return }
    if (!expanded || !matches.length) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(i => (i + 1) % matches.length) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(i => i <= 0 ? matches.length - 1 : i - 1) }
    if (e.key === 'Enter') { e.preventDefault(); if(cursor>=0&&matches[cursor]) choose(matches[cursor]); else if(matches.length===1) choose(matches[0]); else setCursor(0) }
  }
  const listbox = expanded && matches.length > 0
  return <div className="agenda-customer-search">
    <label htmlFor={id}>Nome do cliente</label>
    <div className="agenda-name-input"><Search size={18}/><input id={id} required minLength={2} maxLength={100} autoComplete="off"
      role="combobox" aria-autocomplete="list" aria-expanded={listbox&&!searchPhone}
      aria-controls={listbox&&!searchPhone ? id + '-results' : undefined}
      aria-activedescendant={listbox&&!searchPhone&&cursor>=0&&matches[cursor]?id+'-option-'+cursor:undefined}
      value={name} placeholder="Buscar por nome, WhatsApp ou código"
      onFocus={() => {setFocus('name');setCursor(-1)}} onBlur={() => setFocus(null)}
      onChange={e => { setCursor(-1); setFocus('name'); onName(e.target.value) }}
      onKeyDown={keyboard}/></div>
    {/* Show the name suggestions immediately beneath the name field. */}
    {!searchPhone&&listbox&&<div className="agenda-customer-results" role="listbox" id={id+'-results'} aria-label="Clientes cadastrados">
      {matches.map((c,i)=><CustomerResult key={c.id} customer={c} id={id+'-option-'+i} current={i===cursor} choose={choose}/>)}
    </div>}
    <label htmlFor={id+'-phone'}>WhatsApp com DDD (opcional)</label>
    <div className="agenda-name-input"><Search size={18}/><input id={id+'-phone'} type="tel" inputMode="tel" autoComplete="off"
      role="combobox" aria-autocomplete="list" aria-expanded={listbox&&searchPhone}
      aria-controls={listbox&&searchPhone?id+'-results':undefined}
      aria-activedescendant={listbox&&searchPhone&&cursor>=0&&matches[cursor]?id+'-option-'+cursor:undefined}
      value={phone} readOnly={selected} placeholder="(54) 99999-9999"
      onFocus={()=>{setFocus('phone');setCursor(-1)}} onBlur={()=>setFocus(null)}
      onChange={e=>{setCursor(-1);setFocus('phone');onPhone(e.target.value)}} onKeyDown={keyboard}/></div>
    {searchPhone&&listbox&&<div className="agenda-customer-results" role="listbox" id={id+'-results'} aria-label="Clientes encontrados pelo telefone">
      {matches.map((c,i)=><CustomerResult key={c.id} customer={c} id={id+'-option-'+i} current={i===cursor} choose={choose}/>)}
    </div>}
    {listbox&&matches.some((c,i)=>c.has_account&&matches.some((other,j)=>i!==j&&other.has_account&&other.phone===c.phone))&&<small role="status">Mais de uma conta com o mesmo telefone. Confira o código na área do cliente para usar a conta certa.</small>}
    {selected ? <small className="agenda-customer-selected"><CheckCircle2 size={14}/>{selectedId.startsWith('account:')?'Conta existente selecionada · horário vinculado à conta':'Cadastro existente selecionado · sem duplicação'}</small>
    : loading ? <small role="status">Buscando clientes…</small>
    : failed ? <small role="alert">Não foi possível buscar os clientes. <button type="button" className="link-button" onPointerDown={e=>e.preventDefault()} onClick={()=>{setFocus(searchPhone?'phone':'name');setRetry(v=>v+1)}}>Tentar novamente</button></small>
    : listbox ? <small>Selecione o cadastro existente para preencher os dados automaticamente.</small>
    : expanded ? <small>Nenhum cliente encontrado. Confira os dados e, se for novo, continue preenchendo.</small>
    : <small>Digite pelo menos duas letras do nome ou o WhatsApp para localizar um cliente.</small>}
  </div>
}
function CustomerResult({customer,id,current,choose}:{customer:BookingCustomer;id:string;current:boolean;choose:(c:BookingCustomer)=>void}){
 return <button type="button" id={id} role="option" aria-selected={current} className={current?'is-current':''} onPointerDown={e=>e.preventDefault()} onClick={()=>choose(customer)}><UserRound size={17}/><span><strong>{customer.full_name}</strong><small>{customer.phone||'Sem WhatsApp cadastrado'}</small><small>{customer.has_account?'Conta do cliente · '+customer.account_code:'Cadastro da barbearia'}</small></span><span className="agenda-customer-use">Usar</span></button>
}
