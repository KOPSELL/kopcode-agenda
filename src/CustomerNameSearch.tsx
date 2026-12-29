import { useEffect, useId, useState } from 'react'
import { CheckCircle2, Search, UserRound } from 'lucide-react'
import { supabase } from './lib/supabase'
import type { BookingCustomer } from './agendaGridModel'

export function CustomerNameSearch({ name, selectedId, shopId, onName, onSelect }: {
  name: string; selectedId: string; shopId: string
  onName: (value: string) => void; onSelect: (customer: BookingCustomer) => void
}) {
  const id = useId()
  const [focus, setFocus] = useState(false)
  const [cursor, setCursor] = useState(-1)
  const [remote, setRemote] = useState<{ key: string; rows: BookingCustomer[]; error: boolean }>({ key: '', rows: [], error: false })
  const [retry, setRetry] = useState(0)
  const query = name.trim()
  const selected = Boolean(selectedId)
  const key = shopId+':'+query+':'+retry
  useEffect(() => {
    if (!shopId || !focus || selected || query.length < 2) return
    let active = true
    setRemote(current=>current.key===key?{key:'',rows:[],error:false}:current)
    const timeout = window.setTimeout(async () => {
      try {
        const { data, error } = await supabase.rpc('staff_search_booking_customers',{p_shop:shopId,p_query:query})
        if (active) setRemote({key,rows:error?[]:(data||[]) as BookingCustomer[],error:!!error})
      } catch { if(active) setRemote({key,rows:[],error:true}) }
    }, 220)
    return () => { active = false; window.clearTimeout(timeout) }
  }, [key, query, shopId, focus, selected])
  const matches = remote.key === key ? remote.rows : []
  const expanded = focus && !selected && query.length >= 2
  const loading = expanded && remote.key!==key
  const failed = expanded && remote.key===key && remote.error
  const choose = (customer: BookingCustomer) => { onSelect(customer); setFocus(false); setCursor(-1) }

  return <div className="agenda-customer-search">
    <label htmlFor={id}>Nome do cliente</label>
    <div className="agenda-name-input"><Search size={18}/><input id={id} required minLength={2} maxLength={100} autoComplete="off"
      role="combobox" aria-autocomplete="list" aria-expanded={expanded && matches.length > 0}
      aria-controls={expanded && matches.length ? id + '-results' : undefined}
      aria-activedescendant={expanded && cursor >= 0 && matches[cursor] ? id + '-option-' + cursor : undefined}
      value={name} placeholder="Buscar por nome, WhatsApp ou código"
      onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
      onChange={e => { setCursor(-1); setFocus(true); onName(e.target.value) }}
      onKeyDown={e => {
        if (e.key === 'Escape') { setFocus(false); setCursor(-1) }
        if (!expanded || !matches.length) return
        if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(i => (i + 1) % matches.length) }
        if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(i => i <= 0 ? matches.length - 1 : i - 1) }
        if (e.key === 'Enter') { e.preventDefault(); if(cursor>=0&&matches[cursor]) choose(matches[cursor]); else if(matches.length===1) choose(matches[0]); else setCursor(0) }
      }}/></div>
    {selected ? <small className="agenda-customer-selected"><CheckCircle2 size={14}/>{selectedId.startsWith('account:')?'Conta do cliente selecionada · horário vinculado à conta':'Cliente cadastrado selecionado'}</small>
    : expanded&&matches.length>0 ? <div className="agenda-customer-results" role="listbox" id={id + '-results'} aria-label="Clientes cadastrados">
      {matches.some((customer,index)=>customer.has_account&&matches.some((other,j)=>j!==index&&other.has_account&&other.phone===customer.phone))&&<small role="status">Mais de uma conta com o mesmo telefone. Confirme o código da conta com o cliente.</small>}
      {matches.map((customer, index) => <button type="button" key={customer.id} id={id + '-option-' + index} role="option" aria-selected={index === cursor} className={index === cursor ? 'is-current' : ''} onPointerDown={e => e.preventDefault()} onClick={() => choose(customer)}><UserRound size={17}/><span><strong>{customer.full_name}</strong><small>{customer.phone || 'Sem WhatsApp cadastrado'}</small><small>{customer.has_account?'Conta do cliente · '+customer.account_code:'Cadastro da barbearia'}</small></span><span className="agenda-customer-use">Usar</span></button>)}
    </div> : loading ? <small role="status">Buscando clientes…</small> : failed ? <small role="alert">Não foi possível buscar os clientes. <button type="button" className="link-button" onPointerDown={e=>e.preventDefault()} onClick={()=>{setFocus(true);setRetry(v=>v+1)}}>Tentar novamente</button></small>
    : expanded ? <small>Nenhum cliente encontrado. Confira o nome ou WhatsApp. Se for novo, continue preenchendo.</small>
    : <small>Busque clientes já cadastrados ou digite o nome de um novo cliente.</small>}
  </div>
}
